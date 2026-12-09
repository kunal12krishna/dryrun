# expected: 2^n
# constraints:
# 1 <= nums.length <= 14
class Solution:
    def subsets(self, nums: List[int]) -> List[List[int]]:
        out = [[]]
        for x in nums:
            out += [s + [x] for s in out]
        return out
