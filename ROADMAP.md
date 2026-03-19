# Roadmap

## Near Term

### Iteration 1: Open Source Repository Hardening

- Complete Gitee-first public documentation set
- Remove internal-only planning and checklist documents
- Remove dead assets and clearly unused files
- Continue decomposing oversized workspace and task files

### Iteration 2: Script and Persistence Improvements

- Replace the browser-storage script adapter with a backend persistence implementation
- Unify script data access across scripts page, tasks page, and workspace integrations

### Iteration 3: Cloud Sync Backend

- Implement real provider integrations for GitHub, iCloud, and WebDAV settings
- Add sync status, failure handling, and conflict resolution flows

### Iteration 4: Update Delivery Pipeline

- Connect update settings actions to a real update workflow
- Add end-to-end manifest validation, download, and release asset handling

### Iteration 5: SFTP Transfer Orchestration

- Complete reverse drag/export from remote SFTP to local file manager
- Add task-level transfer jobs, richer retry states, and better session rebinding
- Improve directory transfer conflict handling and large transfer UX

## Current Known Gaps

- Script backend persistence is still a frontend storage stub
- Cloud sync is currently configuration-oriented, not provider-complete
- Update settings page still contains non-wired actions
- Some advanced SFTP transfer flows are incomplete
- Several large files still need structured decomposition
