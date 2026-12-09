# expected: n
# constraints:
# 0 <= n <= 500
class Solution:
    def fib(self, n: int) -> int:
        @cache
        def f(i):
            return i if i < 2 else f(i - 1) + f(i - 2)
        return f(n)
