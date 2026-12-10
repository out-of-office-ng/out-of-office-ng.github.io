// Set to true when something needs a below-the-fold section in the DOM right
// now (a hero button that scrolls to the archive, a #hash link, a return from
// checkout). Every LazySection then mounts.
import { writable } from 'svelte/store';
export const forceMountBelow = writable(false);

// True while a ticket link's sheet is opening: sections that come near the
// viewport wait, so the sheet's code is first in line on a slow phone.
// forceMountBelow still mounts everything at once when it is set.
export const holdLazy = writable(false);
