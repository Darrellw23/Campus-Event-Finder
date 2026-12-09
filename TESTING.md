\# Campus Event Finder - Testing Documentation



\*\*Tester:\*\* Darrell Washington

\*\*Date:\*\* December 8, 2026



\## 1. Testing Objective



The purpose of this testing was to verify the functionality

of the Campus Event Finder application and identify potential

areas for improvement before final submission.



\## 2. Testing Environment



\- Operating System: Windows

\- Runtime: Node.js

\- Application URL: http://localhost:4000

\- Testing Methods: Automated and manual functional testing



\## 3. Automated Testing



Command executed: npm.cmd test



Results:

\- Total tests: 23

\- Passed: 23

\- Failed: 0

\- Skipped: 0

\- Execution time: Approximately 3.41 seconds



The existing automated tests covered authentication, event

searching, filtering, account security, saved events,

user preferences, and database recovery.



\## 4. Manual Functional Testing



| Test Case | Expected Result | Actual Result | Status |

|---|---|---|---|

| Account Registration | Create a new account | Account created successfully | PASS |

| Keyword Search | Return matching events | Volleyball event displayed | PASS |

| Category Filtering | Display relevant category events | Sports and fitness events displayed | PASS |

| Event Details | Display event information | Event information displayed | PASS |

| Save Event | Add event to saved list | Event appeared in saved list | PASS |

| Remove Event | Remove event from saved list | Event disappeared | PASS |

| Invalid Search | Display no-results message | Appropriate message displayed | PASS |

| Settings | Display account settings | Settings displayed successfully | PASS |

| Event Preferences | Retain selected preferences | Preferences remained after refresh | PASS |

| Login and Logout | Successfully exit and access account | Both actions worked | PASS |



\## 5. Recommended Improvements



\- Improve the alignment of category buttons on the home page.

\- Conduct usability testing with five participants.

\- Evaluate the interface across different screen sizes.



\## 6. Testing Limitations



Manual testing focused on the student-facing features.

Category labels and saved-event removal after refreshing

require additional verification.



Participant usability testing has not yet been completed.



\## 7. Conclusion



All 23 existing automated tests passed. Manual testing

confirmed that the primary student-facing features were

operational. No functional defects were identified within

the scope of the completed tests.

&#x09;

