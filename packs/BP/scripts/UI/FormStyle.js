/**
 * Our own look for forms: packs/RP/ui/server_form.json draws a form by its title and by the marks in its texts.
 * That file is made by tools/build_form_ui.py, which has the same titles, marks and button order. FormStack.js opens the forms.
 */

const FormTitles = {
    Premium:   "Simple Arsenal Premium",
    Settings:  "Simple Arsenal Settings",
    Workbench: "Firearms Workbench",
    Materials: "Simple Arsenal Materials",
    Guide:     "Simple Arsenal Guide"
};

/** Color codes that the layout reads and hides. */
const FormMarks = {
    Selected: "§l", //the open tab, the selected item
    Ready:    "§a", //all materials are there
    Fixed:    "§o", //a setting that is always on
    Locked:   "§m"  //needs the full version
};

/**
 * Several short texts in one button, because every button costs time when a form opens: the game also builds its own list of them, hidden behind our layout.
 * Each text has its own length and is filled up with "~". tools/build_form_ui.py reads the lengths from here.
 */
const ItemFields = { flags: 4, group: 20, short: 40, name: 48 }; //after them the stats: "_" and the number of full blocks, for each
const PlaceFields = { line: 8 };                                 //after it the text of the place

/**
 * Only plain letters: the layout counts bytes, and color codes have more than one.
 * @param {Record<string, number>} lengths 
 * @param {Record<string, string>} texts 
 * @returns {string}
 */
function packFields(lengths, texts) {
    return Object.entries(lengths).map(([key, length]) => {
        const text = texts[key] ?? "";
        if(text.length > length || /[^\n -}]/.test(text)) { console.warn(`"${text}" doesn't fit into the field ${key} of FormStyle.js`); }
        return text.slice(0, length).padEnd(length, "~");
    }).join("");
}

export { FormTitles, FormMarks, ItemFields, PlaceFields, packFields };