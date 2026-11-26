"use client";
/**
 * One error summary for a form (audit F9). Field-specific errors are links that focus the field,
 * and each linked field is described by this summary; general refusals keep the database's wording
 * without a made-up field. The first invalid field takes focus when the errors appear.
 */
import { useEffect } from "react";

export type FieldError = { field: string | null; message: string };

const withFields = (errors: FieldError[]) => errors.filter((e): e is { field: string; message: string } => Boolean(e.field));

export function FormErrorSummary({
  errors,
  id = "form-errors",
  title = "Check the following",
}: {
  errors: FieldError[];
  id?: string;
  title?: string;
}) {
  useEffect(() => {
    const first = withFields(errors)[0];
    if (first) document.getElementById(first.field)?.focus();
  }, [errors]);

  useEffect(() => {
    const nodes = withFields(errors)
      .map((e) => document.getElementById(e.field))
      .filter((node): node is HTMLElement => Boolean(node));
    for (const node of nodes) {
      const parts = (node.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
      if (!parts.includes(id)) parts.push(id);
      node.setAttribute("aria-describedby", parts.join(" "));
    }
    return () => {
      for (const node of nodes) {
        const parts = (node.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((p) => p && p !== id);
        if (parts.length) node.setAttribute("aria-describedby", parts.join(" "));
        else node.removeAttribute("aria-describedby");
      }
    };
  }, [errors, id]);

  if (errors.length === 0) return null;
  return (
    <div id={id} className="error-summary" role="alert" data-testid="form-error-summary">
      <strong>{title}</strong>
      <ul>
        {errors.map((e) => (
          <li key={`${e.field ?? "general"}-${e.message}`}>
            {e.field ? (
              <a
                href={`#${e.field}`}
                onClick={(event) => {
                  event.preventDefault();
                  document.getElementById(e.field ?? "")?.focus();
                }}
              >
                {e.message}
              </a>
            ) : (
              e.message
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
