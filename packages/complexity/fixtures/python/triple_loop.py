# expected: n^3
# constraints:
# 1 <= nums.length <= 200
def triples(nums: List[int]) -> int:
    n, count = len(nums), 0
    for i in range(n):
        for j in range(i + 1, n):
            for k in range(j + 1, n):
                if nums[i] + nums[j] + nums[k] == 0:
                    count += 1
    return count
