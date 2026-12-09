# expected: 1
# constraints:
# 1 <= nums.length <= 10^5
def ends(nums: List[int]) -> int:
    return nums[0] + nums[-1]
