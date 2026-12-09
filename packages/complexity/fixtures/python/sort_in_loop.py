# expected: n^2 log n
# accept: n^2
# note: sorting a growing prefix each step
# constraints:
# 1 <= nums.length <= 2000
def prefix_medians(nums: List[int]) -> List[int]:
    out = []
    for i in range(1, len(nums) + 1):
        s = sorted(nums[:i])
        out.append(s[i // 2])
    return out
