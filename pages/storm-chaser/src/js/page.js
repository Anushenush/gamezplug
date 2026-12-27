// What GamezPlug's card runs: it leaves the game's mount function where the card looks for it, with the fonts inside,
// because the card's page may not load anything from outside.
import { mount } from "./game.js";
import big from "../fonts/sofia-xc-800.woff2";
import text from "../fonts/sofia-c-600.woff2";

window.GAME_PAGE = (el, page) => mount(el, { ...page, fonts: [["Sofia Sans Extra Condensed", "800", big], ["Sofia Sans Condensed", "600", text]] });
