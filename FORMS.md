# Rules for Forms

They count for every form of the pack: the opening page, settings, gun guide, workbench, and every new one.

1. **Every form opens with `openPage()`** from `packs/BP/scripts/UI/FormStack.js`, never with `form.show()`. It puts the form on top of the one that opened it.
2. **Closing a form always leads back to the one before it**, whichever way it closes: X, Escape, "Got it!", "Back". A button that finishes a page returns `GoBack`. Only after the first page is nothing left to go back to.
3. **Back means back to the same place**: the same tab and the same selected item. A page keeps what was selected outside of `build()`, and sets it in `answer()` before it opens another page.
4. **Sections of the same page are one form.** Tabs, lists with details and steps are all in it, and the layout switches between them without a new form. A new form is only for a new subject, such as "How to make?" or a material.
5. **The look comes from `tools/build_form_ui.py`**, never from editing `server_form.json`. The order of the buttons has to be the same there and in the script.

What can't follow rule 4: after crafting, the workbench has to open again, because only a new form can show the new amounts. It opens at the same item.

## How to write a page

```js
openPage(player, {
    build: hasPrevious => new ui.ActionFormData().title(FormTitles.Example).button("More").button("Got it!"),
    answer: ({ selection }) => {
        if(selection === 0) { showMore(player); }      // opens on top of this page
        else { return GoBack; }                        // finished
    }
});
```

`build()` runs every time the page shows, so amounts are always up to date. If `answer()` opens nothing and doesn't return `GoBack`, the same page shows again.

## How sections switch without a new form

The game has radio buttons that work on the player's side (`common.toggle` with `$radio_toggle_group`). `tab_cell()` in `tools/build_form_ui.py` makes tabs of them. A section reads its tab with `source_control_name`.

- The names that are read this way must be there only once in the whole file: hidden pages count too. Otherwise tabs stay empty.
- The script doesn't hear about such a click. So give buttons that exist in several sections their own number in each, then the answer tells which section was open.
- One step per binding: `and`, `or` and `not` in the same line come out wrong.

## Every button costs time

The game also builds its own list of all buttons of a form, hidden behind our layout. It can't be turned off without breaking the forms of other add-ons. A form with 268 buttons stopped the game for 0.8 s, one with 113 for about 0.4 s. So:

- A button is only for what the player can press or what needs a picture of its own. Everything else goes into the text of such a button with `packFields()` (`UI/FormStyle.js`). The lengths stand there once, `tools/build_form_ui.py` reads them from there.
- A text to show starts with `_`, which the layout removes (`written()`). The game takes a text that starts with a digit for a number and shows nothing.
- Only plain letters, digits and signs fit in such a text, no `~`. A text that is too long gives a warning in the content log.
- Don't use labels to save buttons: a mix of both is slower, and a click on a label does nothing.

## Check

```
python tools/build_form_ui.py            # after a change: writes the layout
python tools/build_form_ui.py --check    # is it up to date, are rule 1 and the names right?
```
