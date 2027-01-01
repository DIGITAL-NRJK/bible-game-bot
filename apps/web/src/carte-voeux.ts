// L'image des vœux à partager : la bannière redessinée dans l'appareil, sans rien envoyer au serveur.
export interface CarteVoeux {
  emojis: string;
  voeu: string;
  verset: string;
  reference: string;
}

const LARGEUR = 1080;
const MARGE = 50;
const POLICE = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function lignes(c: CanvasRenderingContext2D, texte: string, max: number) {
  const sortie: string[] = [];
  for (const paragraphe of texte.split("\n")) {
    let ligne = "";
    for (const mot of paragraphe.split(" ")) {
      const essai = ligne ? `${ligne} ${mot}` : mot;
      if (ligne && c.measureText(essai).width > max) {
        sortie.push(ligne);
        ligne = mot;
      } else ligne = essai;
    }
    sortie.push(ligne);
  }
  return sortie;
}

async function chargerDessin(svg: SVGSVGElement) {
  const copie = svg.cloneNode(true) as SVGSVGElement;
  copie.removeAttribute("class");
  copie.setAttribute("width", "256");
  copie.setAttribute("height", "256");
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copie))}`;
  await image.decode();
  return image;
}

/** Les couleurs viennent de la bannière affichée (fete.css) : l'image ne peut pas s'en écarter. */
export async function dessinerVoeux(banniere: HTMLElement, contenu: CarteVoeux): Promise<File> {
  const style = getComputedStyle(banniere);
  const couleur = (nom: string) => style.getPropertyValue(nom).trim();
  const dessin = await chargerDessin(banniere.querySelector("svg")!);

  const toile = document.createElement("canvas");
  const c = toile.getContext("2d")!;
  const centre = LARGEUR / 2;
  const utile = LARGEUR - 4 * MARGE;

  // Deux passes : la première mesure la hauteur, la seconde peint.
  function composer(peindre: boolean) {
    let y = MARGE + 60;
    const ecrire = (texte: string, taille: number, graisse: number, teinte: string | CanvasGradient) => {
      c.font = `${graisse} ${taille}px ${POLICE}`;
      c.textAlign = "center";
      c.textBaseline = "top";
      for (const ligne of lignes(c, texte, utile)) {
        if (peindre) {
          c.fillStyle = teinte;
          c.fillText(ligne, centre, y);
        }
        y += taille * 1.3;
      }
    };

    ecrire(contenu.emojis, 76, 400, "#fff");
    y += 30;

    // Le dessin au-dessus, pour que le vœu reste centré comme le reste.
    const taille = 190;
    if (peindre) c.drawImage(dessin, centre - taille / 2, y, taille, taille);
    y += taille + 30;
    c.font = `900 88px ${POLICE}`;
    const titre = lignes(c, contenu.voeu, utile);
    const largeurTitre = Math.max(...titre.map((l) => c.measureText(l).width));
    const degrade = c.createLinearGradient(centre - largeurTitre / 2, 0, centre + largeurTitre / 2, 0);
    degrade.addColorStop(0, couleur("--teinte-1"));
    degrade.addColorStop(0.5, couleur("--teinte-2"));
    degrade.addColorStop(1, couleur("--teinte-3"));
    ecrire(titre.join("\n"), 88, 900, degrade);
    y += 40;

    ecrire(`«\u00a0${contenu.verset}\u00a0»`, 46, 400, couleur("--color-creme"));
    ecrire(`📖 ${contenu.reference}`, 46, 700, couleur("--color-or-clair"));

    y += 50;
    ecrire("📖 Quiz biblique", 50, 900, couleur("--color-or"));
    ecrire(window.location.host, 34, 400, couleur("--color-creme"));
    return Math.ceil(y + 30 + MARGE);
  }

  toile.width = LARGEUR;
  toile.height = composer(false);
  c.fillStyle = couleur("--color-nuit");
  c.fillRect(0, 0, toile.width, toile.height);
  const fond = c.createLinearGradient(MARGE, MARGE, LARGEUR - MARGE, toile.height - MARGE);
  fond.addColorStop(0, couleur("--fond-1"));
  fond.addColorStop(1, couleur("--fond-2"));
  c.fillStyle = fond;
  c.strokeStyle = couleur("--bord-fete");
  c.lineWidth = 7;
  c.beginPath();
  c.roundRect(MARGE, MARGE, LARGEUR - 2 * MARGE, toile.height - 2 * MARGE, 48);
  c.fill();
  c.stroke();
  composer(true);

  const blob = await new Promise<Blob>((ok, echec) => toile.toBlob((b) => (b ? ok(b) : echec(new Error("Image impossible à créer."))), "image/png"));
  return new File([blob], "voeux-quiz-biblique.png", { type: "image/png" });
}
