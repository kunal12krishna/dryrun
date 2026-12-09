# expected: n^2
# constraints:
# 1 <= nums.length <= 3000
def count_pairs(nums: List[int]) -> int:
    count = 0
    for i in range(len(nums)):
        for j in range(i + 1, len(nums)):
            if nums[i] + nums[j] == 0:
                count += 1
    return count
