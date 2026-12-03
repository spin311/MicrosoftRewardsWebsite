# Search automatic rewards

![banner](docs/images/banner.png)

Get the most out of your Microsoft rewards account and earn points every day!

Free and open source under the [MIT License](LICENSE).

If you like the extension, please give it a star on GitHub! <img src="docs/images/github-star.png" alt="icon" height="32">

## Download

[Google Chrome Store](https://chromewebstore.google.com/detail/microsoft-automatic-rewar/ocmmbfdhomnkljmjkmafegefcgcfkefo?utm_source=MicrosoftRewardsWebsite-readme)  

[Firefox Store](https://addons.mozilla.org/en-US/firefox/addon/microsoft-automatic-rewards/?utm_source=MicrosoftRewardsWebsite-readme)

[Mobile app](https://github.com/spin311/MicrosoftRewardsWebsite/releases/tag/app)

  If you enjoy the extension, 5-star rating would mean a lot:) <img src="docs/images/stars5.jpeg" alt="5 Stars" height="16">

### Use at your own risk

Microsoft's Rewards terms prohibit bots and automated searches. Microsoft can limit or suspend accounts and void points. This extension only opens Bing searches in your own browser, but that does not make it allowed. Use it knowing the risk.

## Donate <img src="docs/images/justAGirl.png" alt="Cat" height="64">

Donations help me make tools like this for free in my spare time. Any amount helps! ❤️

Sponsor me on GitHub, or donate with PayPal or any credit card:

[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-GitHub-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/spin311?metadata_source=MicrosoftRewardsWebsite-readme)

[![Donate with PayPal button](https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif)](https://www.paypal.com/donate/?hosted_button_id=4WXEWMN3QGLGY)

### Sponsors

<!-- Cards follow the GitHub Sponsors tiers.
     Top row, $15 a month: picture 120px (s=240), name in <b>, cell width 200, optional message and link.
       The open-spot card stays last in this row.
     Second row, $5 a month: picture 64px (s=128), name in <sub>, cell width 96. Name and picture only.
     Past sponsors, $50 or more once (GitHub Sponsors or PayPal): picture 96px (s=192), name in <b>, cell width 180,
       optional message and link. A PayPal donor without a GitHub name gets a card without a picture.
     Messages and links come through svitspindler.com/contact or a PayPal note. One short line in the sponsor's words,
       read before adding. Put it after the name's </a>:
       <br><sub>Their message</sub><br><sub><a href="https://example.com">example.com</a></sub>
     Every <td> gets valign="top" so the cards in a row line up. -->

These people keep my extensions free and maintained. Thank you! [Become a sponsor](https://github.com/sponsors/spin311?metadata_source=MicrosoftRewardsWebsite-readme) to join them.

<table>
  <tr>
    <td align="center" valign="top" width="200">
      <a href="https://github.com/sponsors/spin311?metadata_source=MicrosoftRewardsWebsite-readme-spot"><img src=".github/assets/sponsor-spot.svg" width="120" height="120" alt="Open sponsor spot"><br><b>Your name here</b></a><br><sub>with your own message and link</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" valign="top" width="96">
      <a href="https://github.com/ThudMackie"><img src="https://avatars.githubusercontent.com/u/354200217?v=4&s=128" width="64" height="64" alt="ThudMackie"><br><sub>ThudMackie</sub></a>
    </td>
  </tr>
</table>

#### Past sponsors

<table>
  <tr>
    <td align="center" valign="top" width="180">
      <a href="https://github.com/Borsckor"><img src="https://avatars.githubusercontent.com/u/131564239?v=4&s=192" width="96" height="96" alt="Borsckor"><br><b>Borsckor</b></a>
    </td>
  </tr>
</table>

#### What sponsors get

Hundreds of people open these repos every week, so your card gets seen.

- **$5 a month:** your name and picture here and in the READMEs of my other two extensions.
- **$15 a month:** the top spot in all three READMEs. The biggest card, your name in bold, and your own message and link under it: your project, your channel, or just a hello.
- **$50 once**, with [GitHub Sponsors](https://github.com/sponsors/spin311?metadata_source=MicrosoftRewardsWebsite-readme) or [PayPal](https://www.paypal.com/donate/?hosted_button_id=4WXEWMN3QGLGY): a big card under Past sponsors, with your own message and link. It stays there.

Send your message and link through the [contact form on my site](https://svitspindler.com/contact), or write them in the PayPal note. I read each one and add it by hand.

## Features

![Popup Screenshot](docs/images/help3.png)

1. Open 10 random tabs in Bing and close them once they are loaded.
2. Automatically open tabs every day when the browser is opened (turned on by default).
3. Choose duration between tabs opening in seconds (choose 0 to open all tabs at the same time).
4. Number of searches
5. Time in seconds before tab gets closed (choose 0 to close when loaded)
6. GitHub page with code and documentation
7. Visit the Microsoft Rewards site and log in.
8. [Donate with PayPal or any credit card](https://www.paypal.com/donate/?hosted_button_id=4WXEWMN3QGLGY).

<img src="docs/images/pin.png" alt="Pin extension" height="64">

Make sure to pin the extension.

## Project structure

The browser extension is built with [WXT](https://wxt.dev/) and React. One
codebase produces both the Chrome (MV3) and Firefox (MV2) builds — there is no
longer a separate source tree per browser.

```
/wxt                        - Browser extension (WXT + React + TypeScript)
  /entrypoints
    background.ts           - Background service worker entry
    /background             - Daily rewards, scheduling, search runner
    rewards.content.ts      - Content script on rewards.bing.com
    bingResult.content.ts   - Content script on Bing search results
    /popup                  - Popup UI (React)
    /components             - Shared React components
    /hooks                  - React hooks (storage, search progress)
    /utils                  - Search, progress, settings, helpers
    /data                   - Search term pool
    /enums, /types          - Shared TypeScript definitions
  /public                   - Static assets copied into the build (icons)
  wxt.config.ts             - Manifest and build configuration
/microsoft_rewards_app      - Android app (Flutter)
/assets                     - Source icon artwork (icon.svg)
/scripts                    - Maintenance scripts (icon rasterization)
/docs                       - Documentation and README images
```

## Development

All extension commands run from the `wxt` directory:

```bash
cd wxt
npm install

npm run dev              # Chrome, hot reload
npm run dev:firefox      # Firefox, hot reload

npm run compile          # TypeScript typecheck
npm run test             # Unit tests (Vitest)

npm run build            # Production build -> wxt/dist/chrome-mv3
npm run build:firefox    # Production build -> wxt/dist/firefox-mv2
npm run zip              # Packaged zip for store upload
npm run zip:firefox
```

Build output lives in `wxt/dist` and is **not** committed — releases are
published to the web stores and to GitHub Releases.

To load an unpacked development build: run `npm run build`, then in Chrome open
`chrome://extensions`, enable Developer mode, and "Load unpacked" from
`wxt/dist/chrome-mv3`.

### Legacy code

Versions before the WXT rewrite used hand-written `chrome/` and `firefox/`
source trees with committed compiled output. That code has been removed from
the default branch and preserved on the [`legacy`](https://github.com/spin311/MicrosoftRewardsWebsite/tree/legacy)
branch. Nothing on the default branch depends on it.

## License

[MIT License](LICENSE). Free and open source: you can use, change and share the code, as long as you keep the copyright notice.

The MIT License applies to every version, including 3.3.0, which shipped under the PolyForm Noncommercial License 1.0.0.

## Contact

If you have any suggestions or questions, you can contact me at [spin311pro@gmail.com](mailto:spin311pro@gmail.com).

Enjoy your rewards! 😊
