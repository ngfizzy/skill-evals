# Source lifetime

The catalog callback runs while the opened roots are available. Git-backed file reads use those
snapshots during the callback. The callback returns case data and, for live evaluation, prepared
bundle text and Git provenance. [Catalog lifetime](../with-catalog.ts)

```mermaid
sequenceDiagram
    participant C as Caller
    participant S as withCatalog()
    participant R as RootResolver
    participant G as ResolvedRoots
    participant L as Catalog

    C->>S: Pass root inputs, signal, and callback
    S->>R: open(roots, signal)
    R->>R: Parse all root inputs
    loop Each root in input order
        R->>R: Open a local root or fetch a Git snapshot
    end
    alt Opening a root fails
        R->>G: Dispose previously opened Git snapshots
        R-->>S: Reject source setup
        S-->>C: Propagate failure
    else Roots are open
        R-->>S: Return ResolvedRoots
        S->>L: Load catalog from opened roots
        opt Catalog load succeeds
            S->>C: Invoke callback with catalog and Git provenance
            C-->>S: Callback returns data or throws
        end
        S->>G: Dispose Git snapshots in finally
        alt Load, callback, or disposal fails
            S-->>C: Propagate failure
        else All steps succeed
            S->>S: Check the abort signal
            S-->>C: Return callback data if active
        end
    end
```

The Git source removes its own temporary repository if opening that snapshot fails. The resolver
then attempts to dispose snapshots opened for earlier inputs. Local roots read directly from disk.
[Git snapshot ownership](../sources/remote-git/skill-root.ts) ·
[Cleanup of opened roots](../sources/root-resolution/resolved.ts)

[Back to the catalog README](../README.md)
