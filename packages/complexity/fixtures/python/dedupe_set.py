# expected: n
# constraints:
# 1 <= nums.length <= 10^5
def dedupe(nums: List[int]) -> int:
    seen = set()
    for x in nums:
        if x not in seen:
            seen.add(x)
    return len(seen)
