# expected: log n
# constraints:
# 1 <= n <= 10^9
def bits(n: int) -> int:
    count = 0
    while n:
        n >>= 1
        count += 1
    return count
