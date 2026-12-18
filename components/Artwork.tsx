/** Klartext mark: a framed page with one full line and one accent line. */
export function Mark() {
  return (
    <span className="mark" aria-hidden="true">
      <span className="mark-line" />
      <span className="mark-line mark-line-accent" />
    </span>
  );
}
