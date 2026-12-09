# expected: n^2
# note: `x in list` is a linear scan; op counting can't see it (no call event), timing can
# constraints:
# 1 <= nums.length <= 5000
# nums consists of distinct integers.
def dedupe_slow(nums: List[int]) -> int:
    seen = []
    for x in nums:
        if x not in seen:
            seen.append(x)
    return len(seen)
