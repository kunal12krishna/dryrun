#include <bits/stdc++.h>
using namespace std;
int main() {
    vector<int> v(3);
    try {
        v.at(5) = 1;
        cout << "no throw\n";
    } catch (const out_of_range&) {
        cout << "caught out_of_range\n";
    }
    try { throw runtime_error("boom"); } catch (const exception& e) { cout << e.what() << "\n"; }
}
