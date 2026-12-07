# Catalog entity dependencies

Follow the arrow labels to see what each entity holds, uses, or produces. Dashed arrows show
optional relationships or links recorded as names or paths.

```mermaid
flowchart TD
    Root["Root (--root)"] -->|selects| Source["Local or Git source"]
    Source -->|supplies directory handles| SkillRoot["SkillRoot"]
    Source -.->|Git uses| Snapshot["Git snapshot"]
    Snapshot -->|carries| Provenance["Git provenance"]

    Catalog["Catalog"] -->|builds one per root| Index["SkillIndex"]
    Index -->|maps skill names to| SkillRoot
    Catalog -->|resolves by name| Skill["Skill"]
    Catalog -->|loads| Case["EvaluationCase"]
    Skill -->|holds| SkillRoot
    Skill -.->|requires by name| Dependency["Dependency<br/>(another Skill)"]
    Case -.->|stores skill name| Skill
    Case -.->|may list paths| Reference["Markdown reference"]

    Case -->|prepared with| Bundle["Skill bundle<br/>(built by evaluation)"]
    Bundle -->|includes instructions from| Skill
    Bundle -->|includes dependency instructions| Dependency
    Bundle -.->|may include text from| Reference
```

`Skill.root` is a `SkillRoot` handle. `Skill.requires` holds dependency names, which evaluation
resolves through the catalog while preparing a bundle. An `EvaluationCase` stores its skill name and
optional reference paths. The bundler reads the files through the resolved skill's root.
[Skill type](../common/types.ts) · [Case data](../cases/evaluation-case.ts) ·
[Text bundler](../../evaluation/preparation/skill-bundler.ts)

[Back to the catalog glossary](../README.md#glossary)
