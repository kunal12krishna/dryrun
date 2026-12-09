# expected: n^2
# constraints:
# 1 <= nums.length <= 3000
def bubble_sort(nums: List[int]) -> List[int]:
    a = list(nums)
    n = len(a)
    for i in range(n):
        for j in range(n - 1 - i):
            if a[j] > a[j + 1]:
                a[j], a[j + 1] = a[j + 1], a[j]
    return a
