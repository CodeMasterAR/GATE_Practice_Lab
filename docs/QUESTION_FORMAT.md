# Question bank format, version 1

Batches are UTF-8 `.json` files in `database/bank/`. Subfolders are not read.
Name new files `YYYY-MM-DD-short-name.json`: files load in name order, and when
two disagree, the one that sorts first is kept.

```json
{
  "schemaVersion": 1,
  "questions": [
    {
      "id": "book1-ch3-q07",
      "exams": ["CS", "DA"],
      "subjectId": "linear-algebra",
      "topicId": "linear-algebra.rank",
      "type": "MCQ",
      "marks": 1,
      "prompt": "What is the rank of the 3 x 3 identity matrix?",
      "options": [{ "id": "A", "text": "1" }, { "id": "B", "text": "3" }],
      "answer": "B",
      "explanation": "Its three rows are linearly independent.",
      "source": { "type": "practice_book", "book": "Book name", "chapter": "3" }
    }
  ]
}
```

| Field | Rule |
| --- | --- |
| `id` | Unique and never reused. Letters, digits, `.` `_` `-`. |
| `exams` | `CS`, `DA` or both, allowed by the catalog. General Aptitude is always both. |
| `subjectId`, `topicId` | From `catalog/topics.json`. Subjects without topics cannot hold questions yet. |
| `type` | `MCQ`, `MSQ` or `NAT`. |
| `marks` | 1 or 2. |
| `prompt` | Text. Code goes between ``` fences. |
| `options` | MCQ and MSQ: two or more `{id, text}`, ids and texts all different. NAT: none. |
| `answer` | MCQ: `"B"`. MSQ: `["A","C"]`. NAT: `{"min": 0.16, "max": 0.17}` (inclusive; equal for one value). |
| `explanation` | Text, may be `""`. |
| `shortcut` | Optional shorter method. |
| `source` | `type`: `practice_book`, `ai_generated`, `previous_year` or `manual`. Add any details (`book`, `chapter`, `reference`). |
| `difficulty` | Optional: `easy`, `medium`, `hard`. |
| `diagram` | Optional file under `database/diagrams/`, written as `diagrams/name.png` (png, jpg, webp, svg). The file must exist. Shown in tests from Phase 2b. |

## Loading rules

- A file with any error adds nothing. Other files still load.
- Same `id` and identical record: stored once.
- Same `id`, anything different: the later file is rejected.
- Different `id`, same type, prompt, option texts and diagram: stored once if the
  answer matches, otherwise the later file is rejected. Spacing is ignored,
  except inside code fences.
