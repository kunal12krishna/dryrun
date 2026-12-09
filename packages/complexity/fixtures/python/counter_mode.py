# expected: n
# constraints:
# 1 <= nums.length <= 10^5
# 0 <= nums[i] <= 100
def mode(nums: List[int]) -> int:
    counts = defaultdict(int)
    for x in nums:
        counts[x] += 1
    return max(counts, key=counts.get)
