# Dryrun's Python harness. Runs inside Pyodide, in a Web Worker (or Node for tests).
# Every entry point takes and returns JSON strings, so the JavaScript side never holds proxies.
import builtins
import collections
import contextlib
import functools
import heapq
import io
import json
import sys
import time
import traceback
import weakref

SOLUTION_FILE = "<solution>"
MAX_STDOUT = 64 * 1024


# --- Pure-Python functools.cache / lru_cache (ADR 009) ---------------------------------------
# CPython's C implementation recurses through the C stack, which browsers cap at a few hundred
# levels; Python-to-Python calls don't. Same API, a constant factor slower on cache hits.

# The pure-Python wrapper adds one Python frame per memoised level, which CPython's C cache
# doesn't. So that code passing on LeetCode doesn't fail here, recursion limits are doubled
# internally once a cache exists, and reported back to user code at the value it asked for.
_real_setrecursionlimit = sys.setrecursionlimit
_real_getrecursionlimit = sys.getrecursionlimit
_limit_scale = [1]


def _user_setrecursionlimit(n):
    _real_setrecursionlimit(int(n) * _limit_scale[0])


def _user_getrecursionlimit():
    return _real_getrecursionlimit() // _limit_scale[0]


def _enable_cache_compensation():
    if _limit_scale[0] == 1:
        user_limit = _user_getrecursionlimit()
        _limit_scale[0] = 2
        _user_setrecursionlimit(user_limit)


sys.setrecursionlimit = _user_setrecursionlimit
sys.getrecursionlimit = _user_getrecursionlimit


# Every cache we create, so each run can start cold (LeetCode runs each test in a fresh state).
_ALL_CACHES = weakref.WeakSet()


def _clear_caches():
    for w in list(_ALL_CACHES):
        w.cache_clear()


_CacheInfo = collections.namedtuple("CacheInfo", ["hits", "misses", "maxsize", "currsize"])
_KWD_MARK = object()


def _make_key(args, kwds, typed):
    key = args
    if kwds:
        key += (_KWD_MARK,)
        for item in kwds.items():
            key += item
    if typed:
        key += tuple(type(v) for v in args)
        if kwds:
            key += tuple(type(v) for v in kwds.values())
    elif len(key) == 1 and type(key[0]) in (int, str):
        return key[0]
    return key


def _lru_wrapper(user_function, maxsize, typed):
    store = {} if maxsize is None else collections.OrderedDict()
    stats = [0, 0]  # hits, misses

    def wrapper(*args, **kwds):
        key = _make_key(args, kwds, typed)
        try:
            result = store[key]
        except KeyError:
            pass
        else:
            stats[0] += 1
            if maxsize is not None:
                store.move_to_end(key)
            return result
        stats[1] += 1
        result = user_function(*args, **kwds)
        if maxsize is None:
            store[key] = result
        elif maxsize > 0:
            store[key] = result
            if len(store) > maxsize:
                store.popitem(last=False)
        return result

    def cache_info():
        return _CacheInfo(stats[0], stats[1], maxsize, len(store))

    def cache_clear():
        store.clear()
        stats[0] = stats[1] = 0

    wrapper.cache_info = cache_info
    wrapper.cache_clear = cache_clear
    wrapper.cache_parameters = lambda: {"maxsize": maxsize, "typed": typed}
    _ALL_CACHES.add(wrapper)
    _enable_cache_compensation()
    return functools.update_wrapper(wrapper, user_function)


def lru_cache(maxsize=128, typed=False):
    if callable(maxsize) and isinstance(typed, bool):
        return _lru_wrapper(maxsize, 128, typed)
    if maxsize is not None and maxsize < 0:
        maxsize = 0
    return lambda f: _lru_wrapper(f, maxsize, typed)


def cache(user_function):
    return _lru_wrapper(user_function, None, False)


functools.lru_cache = lru_cache
functools.cache = cache


# --- LeetCode environment -----------------------------------------------------------------------

PRELUDE = """
from typing import *
import collections, heapq, bisect, math, itertools, functools, string, re, operator, random, sys
from collections import Counter, defaultdict, deque, OrderedDict, namedtuple
from heapq import heappush, heappop, heapify, heappushpop, heapreplace, nlargest, nsmallest
from bisect import bisect_left, bisect_right, bisect, insort, insort_left, insort_right
from itertools import (accumulate, permutations, combinations, combinations_with_replacement,
                       product, groupby, chain, count, zip_longest, pairwise, islice)
from functools import lru_cache, cache, reduce, cmp_to_key, partial
from math import inf, gcd, lcm, comb, perm, factorial, sqrt, isqrt, log, log2, log10, ceil, floor

class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
"""

_prelude_ns = {"__name__": "__solution__", "__builtins__": builtins}
exec(compile(PRELUDE, "<prelude>", "exec"), _prelude_ns)

_state = {"ns": None, "fn": None, "params": None, "returns": None}


def _diag(e):
    if isinstance(e, SyntaxError):
        return {"line": e.lineno or 1, "column": e.offset or 1, "message": f"{type(e).__name__}: {e.msg}"}
    return {"line": 1, "column": 1, "message": f"{type(e).__name__}: {e}"}


def prepare(code):
    """Compile and exec user code in a fresh namespace. Returns diagnostics or ok."""
    _limit_scale[0] = 1
    _real_setrecursionlimit(1000)  # CPython's default, as each new program would see it
    ns = dict(_prelude_ns)
    try:
        compiled = compile(code, SOLUTION_FILE, "exec")
    except SyntaxError as e:
        return json.dumps({"ok": False, "diagnostics": [_diag(e)]})
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compiled, ns)
    except BaseException as e:  # top-level code that raises
        return json.dumps({"ok": False, "diagnostics": [{**_user_location(e), "message": _format_error(e)}]})
    _state["ns"] = ns
    return json.dumps({"ok": True})


def select(entry, class_name, params_json, returns_json):
    ns = _state["ns"]
    if ns is None:
        raise RuntimeError("prepare() must succeed first")
    if class_name:
        cls = ns.get(class_name)
        if cls is None:
            raise NameError(f"class {class_name} is not defined")
        if not callable(getattr(cls, entry, None)):
            raise NameError(f"{class_name}.{entry} is not a method")
        # A fresh instance per call, as LeetCode does per test case.
        factory = lambda: getattr(cls(), entry)
    else:
        fn = ns.get(entry)
        if not callable(fn):
            raise NameError(f"{entry} is not a function")
        factory = lambda: fn
    _state["fn"] = factory
    _state["params"] = json.loads(params_json)
    _state["returns"] = json.loads(returns_json)
    return "ok"


# --- LeetCode JSON <-> Python ---------------------------------------------------------------------

def _build_list(values):
    head = None
    for v in reversed(values or []):
        head = _prelude_ns["ListNode"](v, head)
    return head


def _build_tree(values):
    if not values or values[0] is None:
        return None
    TreeNode = _prelude_ns["TreeNode"]
    nodes = [None if v is None else TreeNode(v) for v in values]
    kids = collections.deque(nodes[1:])
    for node in nodes:
        if node is None:
            continue
        if kids:
            node.left = kids.popleft()
        if kids:
            node.right = kids.popleft()
    return nodes[0]


def _to_python(value, kind):
    k = kind.get("kind")
    if k == "listnode":
        return _build_list(value)
    if k == "treenode":
        return _build_tree(value)
    if k == "array" and isinstance(value, list):
        return [_to_python(v, kind["of"]) for v in value]
    return value


def _to_json(value, seen_depth=0):
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        return value if value == value and abs(value) != float("inf") else str(value)
    if isinstance(value, (list, tuple, collections.deque)):
        return [_to_json(v) for v in value]
    if isinstance(value, (set, frozenset)):
        return sorted((_to_json(v) for v in value), key=repr)
    if isinstance(value, dict):
        return {str(k): _to_json(v) for k, v in value.items()}
    if hasattr(value, "val") and hasattr(value, "next"):
        out, node, steps = [], value, 0
        while node is not None and steps < 100_000:
            out.append(_to_json(node.val))
            node, steps = node.next, steps + 1
        return out
    if hasattr(value, "val") and hasattr(value, "left") and hasattr(value, "right"):
        out, queue = [], collections.deque([value])
        while queue and len(out) < 200_000:
            node = queue.popleft()
            if node is None:
                out.append(None)
                continue
            out.append(_to_json(node.val))
            queue.append(node.left)
            queue.append(node.right)
        while out and out[-1] is None:
            out.pop()
        return out
    return repr(value)


def _teardown(value):
    """Unlink linked lists and trees iteratively before they're freed. CPython frees a chain of
    nodes recursively; in a browser that overflows the engine stack and kills Pyodide at a few
    thousand nodes (ADR 009). Unlinking first makes every node's release O(1) deep."""
    stack = [value]
    seen = set()
    while stack:
        v = stack.pop()
        if isinstance(v, (list, tuple)):
            # Batches repeat the same input object thousands of times: visit each container once.
            if id(v) in seen:
                continue
            seen.add(id(v))
            stack.extend(x for x in v if not isinstance(x, (int, float, str, bool)) and x is not None)
        elif hasattr(v, "next") and hasattr(v, "val") and not hasattr(v, "left"):
            node = v
            while node is not None:
                nxt = getattr(node, "next", None)
                try:
                    node.next = None
                except Exception:
                    break
                node = nxt
        elif hasattr(v, "left") and hasattr(v, "right"):
            todo = [v]
            while todo:
                node = todo.pop()
                if node is None:
                    continue
                todo.append(getattr(node, "left", None))
                todo.append(getattr(node, "right", None))
                try:
                    node.left = node.right = None
                except Exception:
                    pass


def _convert_args(args):
    return [_to_python(a, k) for a, k in zip(args, _state["params"])]


def _result_json(result, args):
    # In-place problems (`-> None`) are judged by the mutated first argument, like LeetCode.
    if _state["returns"].get("kind") == "void" and args:
        return _to_json(args[0])
    return _to_json(result)


# --- Errors --------------------------------------------------------------------------------------

def _user_location(e):
    tb = traceback.extract_tb(e.__traceback__)
    frames = [f for f in tb if f.filename == SOLUTION_FILE]
    if frames:
        return {"line": frames[-1].lineno, "column": 1}
    return {"line": None, "column": None}


def _format_error(e):
    return f"{type(e).__name__}: {e}"


def _error(e):
    kind = "runtime-error"
    if isinstance(e, KeyboardInterrupt):
        kind = "timeout"
    elif isinstance(e, RecursionError):
        kind = "recursion"
    return {"kind": kind, "message": _format_error(e), **_user_location(e)}


# --- Run -----------------------------------------------------------------------------------------

def _fresh():
    """A cold callable: caches cleared and, for methods, a new Solution instance."""
    _clear_caches()
    return _state["fn"]()


def run(args_json):
    args = _convert_args(json.loads(args_json))
    out = io.StringIO()
    fn = _fresh()
    result = None
    t0 = time.perf_counter()
    try:
        with contextlib.redirect_stdout(out):
            result = fn(*args)
        outcome = {"kind": "ok", "value": _result_json(result, args)}
    except BaseException as e:
        result = None
        outcome = _error(e)
    wall = (time.perf_counter() - t0) * 1000
    _teardown([args, result])
    stdout = out.getvalue()
    if len(stdout) > MAX_STDOUT:
        stdout = stdout[:MAX_STDOUT] + f"\n… output truncated at {MAX_STDOUT // 1024} KB"
    return json.dumps({"outcome": outcome, "stdout": stdout, "wallMs": wall})


# --- Timing ----------------------------------------------------------------------------------------

def time_inputs(inputs_json, reps, min_block_seconds, budget_seconds):
    """Median seconds per call for each input. Inputs are copied outside the timed region, and
    fast calls are batched until a timed block lasts at least min_block_seconds."""
    # Fresh inputs are rebuilt from JSON, never deep-copied: deepcopy walks linked lists and trees
    # recursively in C, which overflows the browser's stack on long lists (ADR 009).
    base = json.loads(inputs_json)
    results = []
    deadline = time.perf_counter() + budget_seconds
    sink = io.StringIO()
    for args in base:
        try:
            with contextlib.redirect_stdout(sink):
                # Warm-up, and an estimate of a single call.
                warm, fn = _convert_args(args), _fresh()
                t0 = time.perf_counter()
                kept = fn(*warm)
                single = time.perf_counter() - t0
                # If the call didn't modify its input, a batch can reuse one input instead of
                # rebuilding thousands of copies (which would eat the time budget).
                pristine = _convert_args(args)
                mutates = _to_json(warm) != _to_json(pristine)
                _teardown([warm, kept, pristine])
                batch = 1 if single >= min_block_seconds else min(10_000, int(min_block_seconds / max(single, 1e-7)) + 1)
                samples = []
                for _ in range(reps):
                    if mutates or batch == 1:
                        copies = [_convert_args(args) for _ in range(batch)]
                    else:
                        copies = [_convert_args(args)] * batch
                    outs = [None] * batch
                    if batch == 1:
                        calls = [_fresh()]
                        t0 = time.perf_counter()
                        outs[0] = calls[0](*copies[0])
                    else:
                        calls = [_fresh() for _ in range(batch)]
                        if len(_ALL_CACHES) > 0:
                            # Memoised solutions must start cold every call, or the batch would
                            # time cache hits. Clearing is O(entries), a constant factor here.
                            t0 = time.perf_counter()
                            for k in range(batch):
                                _clear_caches()
                                outs[k] = calls[k](*copies[k])
                        else:
                            t0 = time.perf_counter()
                            for k in range(batch):
                                outs[k] = calls[k](*copies[k])
                    samples.append((time.perf_counter() - t0) / batch)
                    _teardown([copies, outs])
                    sink.seek(0)
                    sink.truncate()
                    if time.perf_counter() > deadline:
                        break
            samples.sort()
            results.append({"ok": True, "seconds": samples[len(samples) // 2], "samples": samples, "batch": batch})
        except BaseException as e:
            results.append({"ok": False, "error": _error(e)})
            break
        if time.perf_counter() > deadline:
            break
    return json.dumps(results)


# --- Operation counting (sys.monitoring) ------------------------------------------------------------
# Counts executed lines of user code, plus a cost model for built-ins whose work is hidden in C:
# list.insert/pop(i)/remove/index/count, sorted/sort, copies, heapq operations. `x in list` is a
# bytecode, not a call, so it stays invisible here; timing mode sees it.

_TOOL = 4  # an id not used by debuggers (0-2) or profilers (2-3)


def _cost_of_call(callable_, arg0):
    try:
        if callable_ in (list.insert, list.remove, list.index, list.count) and isinstance(arg0, list):
            return len(arg0)
        if callable_ is list.pop and isinstance(arg0, list):
            return len(arg0)  # pop(0) is O(n); pop() is cheap but rare to matter, counted conservatively
        if callable_ in (sorted,) and hasattr(arg0, "__len__"):
            n = len(arg0)
            return n * max(1, n.bit_length())
        if callable_ is list.sort and isinstance(arg0, list):
            n = len(arg0)
            return n * max(1, n.bit_length())
        if callable_ in (list, set, dict, tuple, sum, min, max, any, all) and hasattr(arg0, "__len__"):
            return len(arg0)
        if callable_ in (list.copy, dict.copy, set.copy) and hasattr(arg0, "__len__"):
            return len(arg0)
        if callable_ is str.join and hasattr(arg0, "__len__"):
            return len(arg0)
        if callable_ in (heapq.heappush, heapq.heappop, heapq.heappushpop, heapq.heapreplace) and isinstance(arg0, list):
            return max(1, len(arg0).bit_length())
        if callable_ is heapq.heapify and isinstance(arg0, list):
            return len(arg0)
    except Exception:
        return 0
    return 0


def count_inputs(inputs_json):
    """Operation count (and deepest user recursion) for each input."""
    mon = sys.monitoring
    base = [_convert_args(a) for a in json.loads(inputs_json)]
    results = []
    counter = [0, 0, 0]  # ops, depth, max depth

    def on_line(code, line):
        if code.co_filename != SOLUTION_FILE:
            return mon.DISABLE
        counter[0] += 1

    def on_jump(code, src, dest):
        # Backward jumps are loop iterations; LINE alone misses loops that stay on one line
        # (comprehensions, `while i < n: i += 1`).
        if code.co_filename != SOLUTION_FILE:
            return mon.DISABLE
        if dest <= src:
            counter[0] += 1

    def on_call(code, offset, callable_, arg0):
        if code.co_filename != SOLUTION_FILE:
            return mon.DISABLE
        counter[0] += _cost_of_call(callable_, arg0)

    def on_start(code, offset):
        if code.co_filename != SOLUTION_FILE:
            return mon.DISABLE
        counter[1] += 1
        if counter[1] > counter[2]:
            counter[2] = counter[1]

    def on_end(code, offset, *rest):
        if code.co_filename != SOLUTION_FILE:
            return mon.DISABLE
        counter[1] -= 1

    E = mon.events
    mon.use_tool_id(_TOOL, "dryrun-opcount")
    try:
        mon.register_callback(_TOOL, E.LINE, on_line)
        mon.register_callback(_TOOL, E.CALL, on_call)
        mon.register_callback(_TOOL, E.JUMP, on_jump)
        mon.register_callback(_TOOL, E.PY_START, on_start)
        mon.register_callback(_TOOL, E.PY_RESUME, on_start)
        mon.register_callback(_TOOL, E.PY_RETURN, on_end)
        mon.register_callback(_TOOL, E.PY_YIELD, on_end)
        mon.register_callback(_TOOL, E.PY_UNWIND, on_end)
        for args in base:
            counter[0] = counter[1] = counter[2] = 0
            fn = _fresh()
            out_value = None
            mon.set_events(_TOOL, E.LINE | E.JUMP | E.CALL | E.PY_START | E.PY_RESUME | E.PY_RETURN | E.PY_YIELD | E.PY_UNWIND)
            mon.restart_events()
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    out_value = fn(*args)
                ok = True
                err = None
            except BaseException as e:
                ok = False
                err = _error(e)
            finally:
                mon.set_events(_TOOL, 0)
                _teardown([args, out_value])
            if ok:
                results.append({"ok": True, "ops": counter[0], "maxDepth": counter[2]})
            else:
                results.append({"ok": False, "error": err, "maxDepth": counter[2]})
                break
    finally:
        mon.set_events(_TOOL, 0)
        mon.free_tool_id(_TOOL)
    return json.dumps(results)


# --- Recursion limits -------------------------------------------------------------------------------

def set_recursion_limit(n):
    _user_setrecursionlimit(int(n))
    return _user_getrecursionlimit()


def recursion_limit():
    """The limit as user code sees it."""
    return _user_getrecursionlimit()
