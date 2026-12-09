#include <bits/stdc++.h>
using namespace std;
int main() {
    vector<pair<string,int>> people = {{"ana", 31}, {"bo", 25}, {"cy", 31}, {"di", 19}};
    stable_sort(people.begin(), people.end(), [](auto& a, auto& b) { return a.second > b.second; });
    for (auto& [name, age] : people) cout << name << ':' << age << ' ';
    multiset<int> ms = {5, 1, 5, 3};
    ms.erase(ms.find(5));
    map<string, vector<int>> idx;
    string text = "the cat and the hat and the bat";
    stringstream ss(text); string w; int pos = 0;
    while (ss >> w) idx[w].push_back(pos++);
    cout << "| ms " << ms.size() << " | ";
    for (auto& [k, v] : idx) cout << k << '=' << v.size() << ' ';
    vector<int> v = {1, 3, 3, 7, 9};
    cout << "| lb " << (lower_bound(v.begin(), v.end(), 3) - v.begin())
         << " ub " << (upper_bound(v.begin(), v.end(), 3) - v.begin()) << '\n';
}
