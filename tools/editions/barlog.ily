%% Registro per tools/editions: stanghette, volte, note a tempo, abbellimenti, dita, archi e dinamica
%% così come LilyPond li impagina. Ogni riga va nel file pplog.txt della cartella di lavoro.
#(define pp-port (open-file "pplog.txt" "a0"))
#(define staff-count 0)
#(define (mom->str m) (format #f "~a" (ly:moment-main m)))
#(define (bar-logger context)
  (make-engraver
    ((initialize engraver) (format pp-port "SCORE\n"))
    (acknowledgers
      ((bar-line-interface engraver grob source-engraver)
        (let ((n (ly:context-property context 'currentBarNumber))
              (g (ly:grob-property grob 'glyph))
              (mp (ly:context-property context 'measurePosition)))
          (format pp-port "BAR ~a ~a ~a\n" (mom->str (ly:context-current-moment context)) g n)))
      ((volta-bracket-interface engraver grob source-engraver)
        (let ((n (ly:context-property context 'currentBarNumber)))
          (format pp-port "VOLTA ~a\n" (mom->str (ly:context-current-moment context))))))
    (listeners
      ((absolute-dynamic-event engraver event)
        (format pp-port "DYN ~a ~a\n" (mom->str (ly:context-current-moment context)) (ly:event-property event 'text)))
      ((crescendo-event engraver event)
        (format pp-port "HAIR ~a < ~a\n" (mom->str (ly:context-current-moment context)) (ly:event-property event 'span-direction)))
      ((decrescendo-event engraver event)
        (format pp-port "HAIR ~a > ~a\n" (mom->str (ly:context-current-moment context)) (ly:event-property event 'span-direction))))))
#(define (note-logger context)
  (let ((idx staff-count))
    (set! staff-count (+ staff-count 1))
    (make-engraver
      (listeners
        ((note-event engraver event)
          (let* ((m (ly:context-current-moment context))
                 (p (ly:event-property event 'pitch))
                 (len (ly:event-property event 'length)))
            (if (ly:pitch? p)
              (if (= 0 (ly:moment-grace m))
                (format pp-port "NOTE ~a ~a ~a ~a\n" idx (mom->str m) (+ 60 (ly:pitch-semitones p)) (if (ly:moment? len) (mom->str len) "0"))
                (format pp-port "GRACE ~a ~a\n" idx (mom->str m))))))
        ((tie-event engraver event)
          (format pp-port "TIE ~a ~a\n" idx (mom->str (ly:context-current-moment context))))
        ((fingering-event engraver event)
          (format pp-port "FING ~a ~a ~a\n" idx (mom->str (ly:context-current-moment context)) (ly:event-property event 'digit)))
        ((articulation-event engraver event)
          (format pp-port "ART ~a ~a ~a\n" idx (mom->str (ly:context-current-moment context)) (ly:event-property event 'articulation-type)))
        ((slur-event engraver event)
          (format pp-port "SLUR ~a ~a ~a\n" idx (mom->str (ly:context-current-moment context)) (ly:event-property event 'span-direction)))
        ((phrasing-slur-event engraver event)
          (format pp-port "PSLUR ~a ~a ~a\n" idx (mom->str (ly:context-current-moment context)) (ly:event-property event 'span-direction)))))))
\layout {
  \context { \Score \consists #bar-logger }
  \context { \Staff \consists #note-logger }
}
