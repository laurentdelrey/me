# Darkroom interface standards

Darkroom is a precision photo workspace, not a dashboard. Photos are the primary visual material; controls should recede.

## Visual hierarchy
- Neutral gray surfaces, with only modest luminance differences between the editor, inspector, and toolbar.
- No decorative borders around grouped content. Use alignment, spacing, and one divider when a boundary has a purpose.
- Project library: equal contact-sheet frames, composition-preserving image fitting, a quiet title and image count underneath. No card background, elevated container, or hover movement.
- Filmstrip: consistent thumbnail dimensions, filename outside the image, bounded truncation. Selection uses a single outline; hover-reveal removal does not shift the layout.
- Toolbars: balanced leading and trailing groups with a mathematically centered mode selector. Match control heights, baseline, and optical center.
- Use one SVG icon vocabulary (24-unit viewBox, 1.8-unit rounded strokes, intentional 13–18px optical sizes); don't use Unicode arrows, crosses or ellipses as interface icons.
- Keep the image and its actions in the viewport; avoid adding scroll containers where a flex/grid constraint solves the problem.
- Keep destructive actions explicit, local to their object, and undoable where possible.

## Motion
- Use continuous, retargetable damped springs for tactile presses and release, retaining velocity when a target changes. Scale buttons to 0.94, thumbnails to 0.945, project covers to 0.97; return to rest with restrained overshoot. A small hover scale (1.012) is reserved for project covers.
- Use an anchored spring-like selection pill, menu entrances, spring-driven layer disclosure and thumbnail reflow, and a subtle spring modal entrance with a short scale-out dismissal.
- Keep slider values and crop dragging directly coupled to the pointer. Do not animate edited image values or block interactions while a spring settles.
- Honor reduced motion, retain accessible focus/pressed/disabled states, and test interruption and rapid reversal in a real browser.

## Release check
Use a real Chromium or Safari browser at desktop and narrow widths. Verify long project names, selected/hovered thumbnails, keyboard focus, disabled states, removal and undo, copy/paste, project save/reopen, actual center alignment and absence of clipped controls. Capture screenshots of the actual app, not fabricated UI renders. Record interactions where feasible. Do not claim a backend or browser workflow has passed unless it was actually exercised.

References: Apple HIG [Icons](https://developer.apple.com/design/human-interface-guidelines/icons), [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Motion](https://developer.apple.com/design/human-interface-guidelines/motion), [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars); Emil Kowalski [7 Practical Animation Tips](https://emilkowal.ski/ui/7-practical-animation-tips), [Good vs Great Animations](https://emilkowal.ski/ui/good-vs-great-animations); Rauno Freiberg [Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design).
