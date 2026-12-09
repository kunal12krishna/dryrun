# expected: n^2
# constraints:
# 1 <= nums.length <= 3000
def selection_sort(nums: List[int]) -> List[int]:
    a = list(nums)
    for i in range(len(a)):
        m = i
        for j in range(i + 1, len(a)):
            if a[j] < a[m]:
                m = j
        a[i], a[m] = a[m], a[i]
    return a
