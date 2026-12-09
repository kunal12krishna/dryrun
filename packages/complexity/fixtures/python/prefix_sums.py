# expected: n
# constraints:
# 1 <= nums.length <= 10^5
def prefix(nums: List[int]) -> List[int]:
    out = [0] * (len(nums) + 1)
    for i, x in enumerate(nums):
        out[i + 1] = out[i] + x
    return out
