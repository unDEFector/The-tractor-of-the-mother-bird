import { useEffect, useRef } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { json } from '@codemirror/lang-json'
import { bracketMatching, HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

const colors = HighlightStyle.define([
  { tag: tags.propertyName, color: '#2855bb' },
  { tag: tags.string, color: '#087953' },
  { tag: tags.number, color: '#c25212' },
  { tag: [tags.bool, tags.null], color: '#8a36bf' },
])

export default function Editor({ value, onChange, label, plain = false }) {
  const root = useRef(null)
  const editor = useRef(null)
  const update = useRef(onChange)
  const initialValue = useRef(value)
  const readOnly = !onChange
  useEffect(() => { update.current = onChange }, [onChange])

  useEffect(() => {
    const view = new EditorView({
      parent: root.current,
      doc: initialValue.current,
      extensions: [
        lineNumbers(), EditorView.lineWrapping,
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0' }),
        plain ? [] : [json(), syntaxHighlighting(colors)],
        readOnly ? [] : [
          history(), bracketMatching(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.updateListener.of((change) => {
            if (change.docChanged) update.current(change.state.doc.toString())
          }),
        ],
      ],
    })
    editor.current = view
    return () => view.destroy()
  }, [label, readOnly, plain])

  useEffect(() => {
    const view = editor.current
    if (view.state.doc.toString() !== value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
      view.scrollDOM.scrollTop = 0
    }
  }, [value, label, readOnly, plain])

  return <div className="editor" ref={root} />
}
