# expected: n
# constraints:
# 1 <= nums.length <= 10^5
# -10^4 <= nums[i] <= 10^4
class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        best = cur = nums[0]
        for x in nums[1:]:
            cur = max(x, cur + x)
            best = max(best, cur)
        return best
