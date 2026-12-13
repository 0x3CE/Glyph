import type { LocalizedContent } from "../types";

export const imagesToPdf: LocalizedContent = {
  fr: {
    nav: "Convertir des images en PDF",
    metaTitle: "Convertir des images JPG ou PNG en PDF | Glyph",
    metaDescription:
      "Transforme tes photos et images (JPG, PNG, HEIC d'iPhone) en un seul PDF, dans l'ordre que tu veux, au format A4 ou à la taille des images. Gratuit, sans compte.",
    eyebrow: "Gratuit · sans compte",
    h1: "Convertir des images en PDF",
    intro:
      "Des photos d'un document, des scans faits au téléphone, des captures d'écran ? Dépose-les, mets-les dans l'ordre, et Glyph en fait un seul PDF, une image par page.",
    widget: "images",
    sections: [
      {
        h2: "Comment convertir des images en PDF",
        blocks: [
          {
            steps: [
              "Dépose tes images ci-dessus, ou choisis-les sur ton appareil.",
              "Mets-les dans l'ordre : glisse-les à la souris, ou au doigt sur téléphone (appui long, puis glisse). Pivote (↻) ou retire (×) celles qui le demandent.",
              "Choisis le format des pages (A4, Lettre US ou taille de l'image) et les marges.",
              "Clique sur **Créer le PDF**, puis télécharge-le, ou ouvre-le dans l'éditeur pour le signer.",
            ],
          },
        ],
      },
      {
        h2: "Mise en page",
        blocks: [
          {
            list: [
              "**A4 ou Lettre US** : chaque image est centrée sur la page, sans déformation. Une image en largeur donne une page en largeur.",
              "**Taille de l'image** : chaque page prend les proportions de son image, sans bandes blanches.",
              "**Marges** : aucune, ou 1 cm autour de l'image.",
              "L'orientation enregistrée par ton téléphone est respectée : une photo prise en hauteur reste en hauteur.",
            ],
          },
        ],
      },
      {
        h2: "Formats et qualité",
        blocks: [
          {
            p: "JPG, PNG et **les photos d'iPhone (HEIC)**, dans tous les navigateurs, y compris Chrome, Firefox, Windows et Android ; WebP, GIF et la plupart des autres formats selon ton navigateur. Les photos HEIC sont décodées dans ton navigateur : elles ne partent pas plus tôt que les autres.",
          },
          {
            p: "Les images sont préparées **dans ton navigateur** : les très grandes photos sont ramenées à 3000 pixels de côté, assez pour imprimer une page A4 nettement. Les PNG restent sans perte.",
          },
          {
            note: "Le texte présent sur une photo reste une image : il n'est ni cherchable, ni modifiable (Glyph ne fait pas de reconnaissance de caractères).",
          },
        ],
      },
      {
        h2: "Où vont tes images ?",
        blocks: [
          {
            p: "Rien n'est envoyé tant que tu ne cliques pas sur Créer le PDF. À ce moment-là, les images partent en HTTPS vers le serveur de Glyph, qui crée le PDF **en mémoire**, sans rien écrire sur disque, et te le renvoie aussitôt. Rien n'est conservé. Voir la [politique de confidentialité](@privacy).",
          },
        ],
      },
      {
        h2: "Les limites",
        blocks: [
          {
            list: ["30 images et 50 Mo au plus par PDF, après préparation."],
          },
        ],
      },
    ],
    faq: [
      {
        q: "Peut-on mettre plusieurs images dans un seul PDF ?",
        a: "Oui, jusqu'à 30, une par page, dans l'ordre que tu choisis.",
      },
      {
        q: "Peut-on convertir des photos d'iPhone (HEIC) ?",
        a: "Oui, directement, dans tous les navigateurs : pas besoin de les convertir en JPG avant. Depuis un iPhone, tu peux aussi les choisir dans l'app Photos.",
      },
      {
        q: "Est-ce gratuit ?",
        a: "Oui, sans compte, sans publicité et sans filigrane.",
      },
    ],
    related: ["merge", "compress", "sign"],
  },
  en: {
    nav: "Images to PDF",
    metaTitle: "Convert JPG or PNG images to PDF | Glyph",
    metaDescription:
      "Turn your photos and images (JPG, PNG, iPhone HEIC) into one PDF, in the order you want, on A4 pages or at image size. Free, no account.",
    eyebrow: "Free · no account",
    h1: "Convert images to PDF",
    intro:
      "Photos of a document, scans made with your phone, screenshots? Drop them, put them in order, and Glyph turns them into one PDF, one image per page.",
    widget: "images",
    sections: [
      {
        h2: "How to convert images to PDF",
        blocks: [
          {
            steps: [
              "Drop your images above, or pick them from your device.",
              "Put them in order: drag them with the mouse, or with a finger on a phone (press and hold, then drag). Rotate (↻) or remove (×) the ones that need it.",
              "Pick the page size (A4, US Letter or image size) and the margins.",
              "Click **Create PDF**, then download it, or open it in the editor to sign it.",
            ],
          },
        ],
      },
      {
        h2: "Layout",
        blocks: [
          {
            list: [
              "**A4 or US Letter**: each image is centered on the page, without distortion. A landscape image gets a landscape page.",
              "**Image size**: each page takes its image's proportions, with no white bands.",
              "**Margins**: none, or 1 cm around the image.",
              "The orientation your phone recorded is kept: a photo taken upright stays upright.",
            ],
          },
        ],
      },
      {
        h2: "Formats and quality",
        blocks: [
          {
            p: "JPG, PNG and **iPhone photos (HEIC)**, in every browser, Chrome, Firefox, Windows and Android included; WebP, GIF and most other formats depending on your browser. HEIC photos are decoded in your browser: they're sent no earlier than the others.",
          },
          {
            p: "Images are prepared **in your browser**: very large photos are scaled down to 3000 pixels on their long side, enough to print an A4 page sharply. PNGs stay lossless.",
          },
          {
            note: "Text in a photo stays an image: it can't be searched or edited (Glyph doesn't do character recognition).",
          },
        ],
      },
      {
        h2: "Where do your images go?",
        blocks: [
          {
            p: "Nothing is sent until you click Create PDF. Then the images go over HTTPS to Glyph's server, which creates the PDF **in memory**, without writing anything to disk, and sends it straight back. Nothing is kept. See the [privacy policy](@privacy).",
          },
        ],
      },
      {
        h2: "The limits",
        blocks: [
          {
            list: ["30 images and 50 MB at most per PDF, after preparation."],
          },
        ],
      },
    ],
    faq: [
      {
        q: "Can I put several images in one PDF?",
        a: "Yes, up to 30, one per page, in the order you choose.",
      },
      {
        q: "Can I convert iPhone photos (HEIC)?",
        a: "Yes, directly, in every browser: no need to convert them to JPG first. On an iPhone, you can also pick them straight from the Photos app.",
      },
      {
        q: "Is it free?",
        a: "Yes, with no account, no ads and no watermark.",
      },
    ],
    related: ["merge", "compress", "sign"],
  },
};
