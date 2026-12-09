# expected: n
# constraints:
# 1 <= nums.length <= 10^5
def largest(nums: List[int]) -> int:
    best = nums[0]
    for x in nums:
        if x > best:
            best = x
    return best
