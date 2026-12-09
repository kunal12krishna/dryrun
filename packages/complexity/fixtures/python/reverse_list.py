# expected: n
# constraints:
# The number of nodes in the list is in the range [0, 5000].
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        prev = None
        while head:
            head.next, prev, head = prev, head, head.next
        return prev
