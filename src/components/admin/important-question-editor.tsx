"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateImportantQuestionAction } from "@/features/important-questions/actions";
import { IMPORTANT_QUESTION_MAX_LENGTH, type ImportantQuestion } from "@/types";

import { MARKS_OPTIONS, PRIORITY_OPTIONS } from "./important-question-form";

/**
 * Edit dialog for one question (manual or AI): text, marks, priority,
 * module. Module choices are restricted to the question's own subject; the
 * server re-validates. Native <dialog>, same pattern as archive confirm.
 */
export function ImportantQuestionEditor({
  question,
  modules,
  open,
  onClose,
  onSaved,
}: {
  question: Pick<ImportantQuestion, "id" | "question" | "marks" | "priority" | "module_id">;
  modules: { id: string; number: number; name: string }[];
  open: boolean;
  onClose: () => void;
  onSaved?: (q: ImportantQuestion) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), text: useId(), marks: useId(), priority: useId(), module: useId() };
  const [text, setText] = useState(question.question);
  const [marks, setMarks] = useState(question.marks === null ? "" : String(question.marks));
  const [priority, setPriority] = useState<string>(question.priority);
  const [moduleId, setModuleId] = useState(question.module_id);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const r = await updateImportantQuestionAction({ id: question.id, question: text, marks, priority, moduleId });
      if (r.ok) {
        onSaved?.(r.question);
        onClose();
      } else setError(r.fieldErrors ? Object.values(r.fieldErrors)[0] ?? r.message : r.message);
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={ids.title}
      onClose={onClose}
      onCancel={(e) => pending && e.preventDefault()}
      className="bg-background text-foreground m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border p-0 shadow-lg backdrop:bg-black/50"
    >
      {open && (
        <div className="space-y-4 p-6">
          <h2 id={ids.title} className="text-lg font-semibold">
            Edit question
          </h2>
          <div className="space-y-1.5">
            <Label htmlFor={ids.text}>Question</Label>
            <Textarea id={ids.text} value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={IMPORTANT_QUESTION_MAX_LENGTH} disabled={pending} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor={ids.marks}>Marks</Label>
              <NativeSelect id={ids.marks} value={marks} onChange={setMarks} options={MARKS_OPTIONS} placeholder="Not specified" allowEmpty disabled={pending} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={ids.priority}>Priority</Label>
              <NativeSelect id={ids.priority} value={priority} onChange={setPriority} options={PRIORITY_OPTIONS} placeholder="Priority" disabled={pending} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={ids.module}>Module</Label>
              <NativeSelect id={ids.module} value={moduleId} onChange={setModuleId} options={modules.map((m) => ({ value: m.id, label: `Module ${m.number}` }))} placeholder="Module" disabled={pending || modules.length === 0} />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" onClick={save} disabled={pending || text.trim().length < 10}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
