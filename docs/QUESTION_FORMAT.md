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
| `source` | `type`: `practice_book`, `ai_generated`, `previous_year` or `manual`. Add any details (`book`, `chapter`, `question`, `reference`, `url`). `note`: a doubt to check, shown in the review. `crossCheck` (`agree`/`disagree`) and `via: "ai"` are set only by the app in Online mode. |
| `difficulty` | Optional: `easy`, `medium`, `hard`. |
| `diagram` | Optional file under `database/diagrams/`, written as `diagrams/name.png` (png, jpg, webp, svg). The file must exist. Shown below the question, fitted to the screen width, in tests and in the results review; several questions may share one image. A file that cannot be loaded shows a short note instead. |

## Loading rules

- A file with any error adds nothing. Other files still load.
- Same `id` and identical record: stored once.
- Same `id`, anything different: the later file is rejected.
- Different `id`, same type, prompt, option texts and diagram: stored once if the
  answer matches, otherwise the later file is rejected. Spacing is ignored,
  except inside code fences.

## Files the app writes

- Online mode saves each completed set as a new batch,
  `database/bank/YYYY-MM-DD-HHMMSS-online.json` (ids `ai-YYYYMMDD-HHMMSS-NNN`).
  Questions already in the bank are reused, not copied.
- Every submitted Offline or Online test is saved once as
  `database/history/ATTEMPT-ID.json` (version 1): mode, filters, score, marks,
  accuracy, time, per-topic results and a full copy of the attempt for review.
  The app never overwrites or deletes these files.
- Your verdicts on answer keys (Report a problem, Answer is right) are saved as
  `database/reviews/review-TIME-XXXXXX.json`:
  `{version: 1, id, questionId, status: checked|unchecked|disputed, note, createdAt}`.
  The latest review of a question wins. The bank files are never edited.

## Answer status

| Status | Default for | Used in tests |
| --- | --- | --- |
| checked | practice book, previous year, manual; AI questions a second AI agreed with | always |
| unchecked | AI questions not cross-checked; any question with a `source.note` | unless "Checked only" is chosen |
| disputed | AI questions a second AI disagreed with; anything you reported | never |

## File layout

Any valid JSON loads. Files written by the app and the importer save space:
a batch has one compact question per line
(`{"schemaVersion":1,"questions":[` newline, one question per line, `]}`);
history and review records are one compact line. To edit a question by hand,
change its line and keep the commas between lines.

