# Jarvis

Jarvis est un assistant personnel conçu pour travailler sur l’appareil. Jarvis Local propose la conversation dans le navigateur, sur Windows et sur Android. L’agent macOS ajoute des outils pour travailler avec les fichiers, les documents et les applications du Mac.

**[Ouvrir Jarvis Local dans le navigateur](https://raphaelflipo.github.io/jarvis/app/)** · **[Choisir une version](https://raphaelflipo.github.io/jarvis/)** · [Toutes les préversions](https://github.com/raphaelflipo/jarvis/releases)

![Écran d’accueil de l’agent macOS avec la recherche et les raccourcis de tâches](docs/images/accueil.jpg)

_Interface de l’agent macOS._

## Choisir une édition

| Appareil | Édition | Accès |
| --- | --- | --- |
| Navigateur | Jarvis Local, application web installable | [Ouvrir l’application](https://raphaelflipo.github.io/jarvis/app/) |
| Mac Apple Silicon, macOS 14+ | Agent 3.3.0-rc.1 | [Télécharger le DMG](https://github.com/raphaelflipo/jarvis/releases/download/v3.3.0-rc.1/Jarvis-3.3.0-rc.1-macOS-arm64.dmg) |
| Windows x64, Windows 10+ | Local 3.3.0-rc.2 | [Télécharger l’installateur EXE](https://github.com/raphaelflipo/jarvis/releases/download/v3.3.0-rc.2/Jarvis-3.3.0-rc.2-Windows-x64-Setup.exe) |
| Android 10+ | Local 3.3.0-rc.2 | [Télécharger l’APK signé](https://github.com/raphaelflipo/jarvis/releases/download/v3.3.0-rc.2/Jarvis-3.3.0-rc.2-Android.apk) |
| iPhone et iPad | Jarvis Local dans Safari | [Ouvrir l’application web](https://raphaelflipo.github.io/jarvis/app/) |

Jarvis Local télécharge un modèle la première fois. **SmolLM2 135M** occupe environ 140 Mo et convient surtout à l’anglais. **Qwen3 0.6B** occupe environ 628 Mo et répond mieux en français. Prévoir au moins 4 Go de RAM pour commencer et davantage pour Qwen3. Après la mise en cache des ressources et du modèle, la conversation locale peut fonctionner hors connexion.

## Installer les préversions

- **Mac.** Ouvrir le DMG, glisser Jarvis dans Applications, puis choisir « Installer le modèle local ». Le paquet utilise une signature ad hoc. La notarisation et la distribution par Developer ID restent à valider. Si Gatekeeper bloque l’ouverture, garder les protections macOS actives. [Notes macOS](RELEASE-NOTES-3.3.0-rc.1.md)
- **Windows.** Ouvrir l’installateur, suivre l’assistant, puis choisir un modèle. Des avertissements Windows peuvent apparaître en attendant la signature Authenticode. Les essais de cette préversion ont été effectués sur un runner Windows.
- **Android.** Installer l’APK depuis la préversion, puis ouvrir Jarvis et choisir un modèle. Si Android demande une autorisation d’installation pour le navigateur, la retirer ensuite. Le bilan décrit les essais sur émulateur.
- **iPhone et iPad.** Utiliser Safari pour l’édition web. Le paquet iOS natif et sa distribution font l’objet d’une préparation distincte. [Préparation iOS](native/ios/SUBMISSION.md)

[Notes de la préversion Windows et Android](RELEASE-NOTES-3.3.0-rc.2.md) · [Conditions d’installation et contrôles](https://raphaelflipo.github.io/jarvis/)

## Données et fonctionnement hors ligne

Jarvis Local conserve les conversations dans un profil de l’application. Les 40 derniers messages sont sauvegardés et jusqu’à 12 messages récents alimentent le contexte du modèle. Les réglages permettent de vider l’historique et le cache des modèles.

Le premier accès télécharge les fichiers depuis GitHub et les modèles depuis Hugging Face pour l’édition Local ou Ollama pour l’agent Mac. Ces services reçoivent les informations de connexion habituelles. La conversation locale reste sur l’appareil. Les outils web et les intégrations externes de l’agent Mac utilisent Internet quand ils sont configurés et sollicités.

L’agent Mac utilise le profil `~/.jarvis`. Les opérations sur les fichiers s’appuient sur les dossiers autorisés, le shell protégé et les copies de récupération. [Architecture et permissions](docs/ARCHITECTURE.md)

## Sources, tests et licences

- [Édition Local](local-app/README.md) et [vérifications web](local-app/VERIFICATION.md). Depuis `local-app`, `npm test` contrôle le cache, le service worker et l’historique.
- [Compilation et publication](native/BUILD.md). Les conteneurs natifs embarquent les ressources issues de `local-app`. Les contrôles Windows et Android couvrent l’installation, la reprise de l’historique et l’inférence locale dans les environnements décrits dans les notes.
- [Licence MIT](LICENSE) pour le code Jarvis. Les composants et modèles tiers conservent leurs licences. [Notices de l’édition Local](local-app/THIRD-PARTY-NOTICES.txt)
