# expected: n^2
# note: list.pop(0) shifts every element
# constraints:
# 1 <= nums.length <= 2 * 10^4
def drain(nums: List[int]) -> int:
    q = list(nums)
    total = 0
    while q:
        total += q.pop(0)
    return total
