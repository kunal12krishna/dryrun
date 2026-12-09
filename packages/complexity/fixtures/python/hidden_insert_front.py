# expected: n^2
# note: hidden O(n) per insert at the front
# constraints:
# 1 <= nums.length <= 2 * 10^4
def reversed_copy(nums: List[int]) -> List[int]:
    out = []
    for x in nums:
        out.insert(0, x)
    return out
