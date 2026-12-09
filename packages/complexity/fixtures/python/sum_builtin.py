# expected: n
# note: the loop is inside C; op counting relies on the cost model
# constraints:
# 1 <= nums.length <= 10^5
def total(nums: List[int]) -> int:
    return sum(nums)
