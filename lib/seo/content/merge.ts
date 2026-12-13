import type { LocalizedContent } from "../types";

export const merge: LocalizedContent = {
  fr: {
    nav: "Fusionner des PDF",
    metaTitle: "Fusionner des PDF et réordonner les pages | Glyph",
    metaDescription:
      "Assemble plusieurs PDF en un seul, en mettant les pages dans l'ordre que tu veux : glisse, pivote, retire. Gratuit, sans compte, sans filigrane.",
    eyebrow: "Gratuit · sans compte",
    h1: "Fusionner des PDF, dans l'ordre que tu veux",
    intro:
      "Dépose tes PDF : toutes leurs pages s'affichent. Glisse-les dans l'ordre voulu, en mélangeant les fichiers si besoin, pivote une page scannée de travers, retire une page blanche, puis fusionne.",
    widget: "merge",
    sections: [
      {
        h2: "Comment fusionner des PDF",
        blocks: [
          {
            steps: [
              "Dépose tes PDF ci-dessus, ou choisis-les sur ton appareil. Tu peux en ajouter d'autres à tout moment.",
              "Mets les pages dans l'ordre : glisse-les à la souris, ou au doigt sur téléphone (appui long, puis glisse).",
              "Pivote (↻) ou retire (×) les pages qui le demandent.",
              "Clique sur **Fusionner**, puis télécharge le PDF, ou ouvre-le dans l'éditeur pour le signer, le caviarder ou corriger une ligne.",
            ],
          },
        ],
      },
      {
        h2: "Page par page, pas seulement fichier par fichier",
        blocks: [
          {
            p: "Chaque page de chaque fichier est une vignette que tu places où tu veux. Une couleur et une lettre indiquent de quel fichier elle vient. Tu peux ainsi intercaler une annexe au milieu d'un contrat, regrouper des factures dans l'ordre des dates, ou remettre dans l'ordre un document scanné en vrac.",
          },
          {
            p: "Au clavier, sélectionne une vignette et déplace-la avec les flèches ← et →.",
          },
        ],
      },
      {
        h2: "Où vont tes fichiers ?",
        blocks: [
          {
            p: "Les vignettes sont créées **dans ton navigateur** : rien n'est envoyé tant que tu ne cliques pas sur Fusionner. À ce moment-là, les fichiers partent en HTTPS vers le serveur de Glyph, qui assemble le PDF **en mémoire**, sans rien écrire sur disque, et te le renvoie aussitôt. Rien n'est conservé, pas même le temps d'une session. Voir la [politique de confidentialité](@privacy).",
          },
        ],
      },
      {
        h2: "Les limites",
        blocks: [
          {
            list: [
              "20 fichiers et 50 Mo au plus par fusion, et 500 pages dans le PDF obtenu.",
              "Les PDF protégés par mot de passe ne peuvent pas être fusionnés : retire d'abord le mot de passe.",
              "Les liens et les annotations des pages sont conservés ; les signets (le sommaire) des fichiers d'origine ne sont pas repris.",
            ],
          },
        ],
      },
    ],
    faq: [
      {
        q: "Peut-on fusionner des PDF sur téléphone ?",
        a: "Oui. Les pages se réordonnent au doigt : un appui long sur une vignette, puis glisse-la. Un simple balayage fait défiler la page.",
      },
      {
        q: "Mes fichiers sont-ils conservés ?",
        a: "Non. Ils sont assemblés en mémoire et le PDF fusionné t'est renvoyé immédiatement ; rien ne reste sur le serveur.",
      },
      {
        q: "Peut-on modifier le PDF fusionné ?",
        a: "Oui : le bouton « Modifier ce PDF » l'ouvre directement dans l'éditeur de Glyph, pour corriger du texte, caviarder ou signer.",
      },
      {
        q: "Est-ce gratuit ?",
        a: "Oui, sans compte, sans publicité et sans filigrane.",
      },
    ],
    related: ["editText", "sign", "redact"],
  },
  en: {
    nav: "Merge PDFs",
    metaTitle: "Merge PDFs and reorder their pages | Glyph",
    metaDescription:
      "Combine several PDFs into one, with the pages in the order you want: drag, rotate, remove. Free, no account, no watermark.",
    eyebrow: "Free · no account",
    h1: "Merge PDFs, in the order you want",
    intro:
      "Drop your PDFs: all their pages show up. Drag them into order, mixing files if needed, rotate a page scanned sideways, remove a blank page, then merge.",
    widget: "merge",
    sections: [
      {
        h2: "How to merge PDFs",
        blocks: [
          {
            steps: [
              "Drop your PDFs above, or pick them from your device. You can add more at any time.",
              "Put the pages in order: drag them with the mouse, or with a finger on a phone (press and hold, then drag).",
              "Rotate (↻) or remove (×) the pages that need it.",
              "Click **Merge**, then download the PDF, or open it in the editor to sign it, redact it or fix a line.",
            ],
          },
        ],
      },
      {
        h2: "Page by page, not just file by file",
        blocks: [
          {
            p: "Every page of every file is a thumbnail you can place anywhere. A color and a letter show which file it comes from. You can slip an appendix into the middle of a contract, sort invoices by date, or put a document scanned out of order back in order.",
          },
          {
            p: "With a keyboard, select a thumbnail and move it with the ← and → keys.",
          },
        ],
      },
      {
        h2: "Where do your files go?",
        blocks: [
          {
            p: "Thumbnails are made **in your browser**: nothing is sent until you click Merge. Then the files go over HTTPS to Glyph's server, which assembles the PDF **in memory**, without writing anything to disk, and sends it straight back. Nothing is kept, not even for a session. See the [privacy policy](@privacy).",
          },
        ],
      },
      {
        h2: "The limits",
        blocks: [
          {
            list: [
              "20 files and 50 MB at most per merge, and 500 pages in the resulting PDF.",
              "Password-protected PDFs can't be merged: remove the password first.",
              "Links and annotations on the pages are kept; the bookmarks (outline) of the original files are not carried over.",
            ],
          },
        ],
      },
    ],
    faq: [
      {
        q: "Can I merge PDFs on my phone?",
        a: "Yes. Pages are reordered with a finger: press and hold a thumbnail, then drag it. A plain swipe scrolls the page.",
      },
      {
        q: "Are my files kept?",
        a: "No. They are assembled in memory and the merged PDF is sent straight back to you; nothing stays on the server.",
      },
      {
        q: "Can I edit the merged PDF?",
        a: "Yes: the “Edit this PDF” button opens it right away in Glyph's editor, to fix text, redact or sign.",
      },
      {
        q: "Is it free?",
        a: "Yes, with no account, no ads and no watermark.",
      },
    ],
    related: ["editText", "sign", "redact"],
  },
};
