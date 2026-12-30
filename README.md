# Hearing Pack

Turns photos and PDFs into one evidence file for tenancy hearings in Ontario, BC and Alberta and Small Claims Court cases in Ontario, with numbered pages and a contents list.

**[Open Hearing Pack](https://glinnt.github.io/hearing-pack/)**

![The page: add files, enter your hearing, get one PDF](docs/page.png)

The Board's [Practice Direction on Evidence](https://tribunalsontario.ca/documents/ltb/Practice%20Directions/Practice%20Direction%20on%20Evidence.html) asks for both. Doing it by hand takes a while and it's easy to get a page number wrong.

- Everything happens in the browser. The page is blocked from sending anything over the internet.
- Page numbers go in a new strip below each page, so they never cover your documents.
- Contents entries are clickable, and the file has bookmarks.
- It shows the usual deadline: 7 or 5 days for the Board, 30 or 14 days for Small Claims Court, and 14, 7 or 2 clear days for BC's Residential Tenancy Branch, and 24 hours for Alberta's RTDRS.
- It splits long screenshots of texts across pages, between messages, so they stay readable.
- A separate page, [texts.html](https://glinnt.github.io/hearing-pack/texts.html), prints text messages for court: screenshots in, numbered and labelled pages out.
- It opens HEIC photos, the kind iPhones save, in any modern browser.
- It warns when the file is too big for the Board's email or for BC's or Alberta's upload site, and can make the photos smaller.

It can't open password-locked PDFs, and item names need English or French letters.

This is a formatting tool, not legal advice, and it isn't connected to the Landlord and Tenant Board, BC's Residential Tenancy Branch, Alberta's RTDRS or any court.

There's also a [rental damage calculator](https://glinnt.github.io/hearing-pack/damage.html): what a damaged carpet, wall or appliance should cost after its age, using the useful life tables from Ontario, BC and Alberta.

## Guides
- [How to submit evidence to the LTB in Ontario](https://glinnt.github.io/hearing-pack/guide.html)
- [How to prepare evidence for Small Claims Court in Ontario](https://glinnt.github.io/hearing-pack/small-claims.html)
- [How to prepare evidence for an RTB hearing in BC](https://glinnt.github.io/hearing-pack/bc.html)
- [How to prepare evidence for an RTDRS hearing in Alberta](https://glinnt.github.io/hearing-pack/alberta.html)
- [Print text messages for court](https://glinnt.github.io/hearing-pack/texts.html)
- [Landlord charging you for damage in Ontario?](https://glinnt.github.io/hearing-pack/damage-ontario.html)

## Run it

It's a plain web page with nothing to build. Put the folder on any web host, or run `python3 -m http.server` in it and open http://localhost:8000.

## Test it

Needs Node and `pdftotext`: `node test.js`

## License

Copyright 2026 GLINNT. Free to use and change under the [Apache License 2.0](LICENSE), as long as the copyright notice stays. It includes [pdf-lib](https://github.com/Hopding/pdf-lib), which is [MIT](pdf-lib.LICENSE.md), and [libheif](https://github.com/strukturag/libheif), which is [LGPL v3](libheif.LICENSE.txt).
