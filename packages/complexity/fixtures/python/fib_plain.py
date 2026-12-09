# expected: 2^n
# constraints:
# 0 <= n <= 22
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)
