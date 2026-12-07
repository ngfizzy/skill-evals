# Catalog flow

Listing and live evaluation share the same catalog setup. Inside the callback, listing selects cases
for terminal output and evaluation selects cases and prepares their skill context.
[List command](../../cli/commands/list/command.ts) ·
[Run preparation](../../evaluation/preparation/evaluation-run-preparer.ts)

```mermaid
flowchart TD
    List["ListCommand.run()"] --> Scope["withCatalog()"]
    Evaluate["EvaluationRunPreparer.prepare()"] --> Scope
    Scope --> Open["RootResolver.open()<br/>Parse inputs and open sources"]
    Open --> Load["Catalog.load()"]
    Load --> Discover["SkillIndex.buildAll()<br/>Find directories with SKILL.md"]
    Discover --> Read["EvalFileReader.read()<br/>Read eval files for loaded skills"]
    Read --> Select["Catalog.select() inside the callback<br/>Apply case and skill filters"]
    Select -->|Listing| Cases["Return selected cases"]
    Select -->|Live evaluation| Bundle["Resolve dependencies and build case bundles"]
    Cases --> Cleanup["withCatalog() disposes Git snapshots"]
    Bundle --> Cleanup
```

`--load-skill` narrows the eval files the catalog reads after discovery. `--skill` and `--case`
filter the cases that are already loaded. The callback data is available to the caller after
cleanup. [Catalog loading and selection](../catalog.ts) · [Catalog lifetime](../with-catalog.ts)

[Back to the catalog README](../README.md)
