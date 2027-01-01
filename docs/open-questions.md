# Open Questions

Unresolved items, ideas, and things to investigate. Move items out of here once they become a feature spec or a decision.

## Questions

- [ ] Should clicking a highlighted word show its definition (tooltip/popup)?
- [x] Should there be an on/off toggle for highlighting?
  - **Resolved in F-08:** Highlight toggle added to popup
- [x] Export/import word list?
  - **Resolved in F-15:** JSON backup with import, plus a weekly automatic backup
- [ ] Highlight color customization?
- [x] Should "seen" state (clicked → blue) persist across page loads?
  - **Resolved in F-04:** Replaced by three-state lifecycle (unfamiliar → learning → familiar) which persists via `chrome.storage.local`
- [ ] Additional languages beyond English, French, Spanish, Korean, and Japanese? (German, Italian, etc.)
  - Spanish added in F-12, Korean in F-17, Japanese in F-19. Italian blocked on finding a suitable CEFR dataset (KELLY project has one in XLS format).
- [ ] Improve French lemmatizer coverage — expand irregular verb table or integrate a dictionary-based lookup
- [ ] Auto-detect page language instead of requiring manual switching?

<!-- Add new questions here -->
