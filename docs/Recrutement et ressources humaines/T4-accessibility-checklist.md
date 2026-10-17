# T4: Liste de vérification d'accessibilité

## Contexte

Les tests d'accessibilité automatisés avec axe-core nécessitent un navigateur (Playwright/Puppeteer). Le projet utilise actuellement Vitest pour les tests e2e au niveau API, sans automation de navigateur.

Cette checklist documente les vérifications manuelles d'accessibilité à effectuer pour les pages de candidatures.

## Pages à vérifier

1. `/app/mes-candidatures` (Mes candidatures - candidat)
2. `/app/offres/[id]` (Candidatures d'une offre - PM)

## Configurations de test

Pour chaque page, tester :

- **Thèmes** : clair, sombre
- **Viewports** : mobile (390px), desktop (1440px)

Total : **2 pages × 2 thèmes × 2 viewports = 8 configurations**

## Vérifications manuelles

### 1. Utilisation de jetons sémantiques (✅ Confirmé dans le code)

**Statut** : Les badges utilisent des jetons sémantiques cohérents avec le design system.

```tsx
// my-applications.tsx et offer-applications-list.tsx
function getStatusColor(status: string): string {
  switch (status) {
    case "APPLIED":
      return "bg-info-soft text-info";
    case "SHORTLISTED":
      return "bg-warning-soft text-warning";
    case "ACCEPTED":
      return "bg-success-soft text-success";
    case "REJECTED":
      return "bg-danger-soft text-danger";
    case "WITHDRAWN":
      return "bg-muted text-muted-foreground";
    default:
      return "bg-muted text-foreground";
  }
}
```

**Aucune couleur brute (hex, rgb)** n'est utilisée. Tous les badges utilisent les jetons du design system.

### 2. Tailles de cible tactile (✅ Confirmé dans le code)

**Statut** : Tous les boutons respectent la taille minimale de 44×44px (WCAG 2.5.5).

```tsx
// button.tsx
const buttonVariants = cva(
  "...",
  {
    variants: {
      size: {
        default: "min-h-11 px-5 text-base",    // 44px
        sm: "min-h-11 px-4 text-sm",           // 44px (still touch first)
        lg: "min-h-12 px-7 text-base",         // 48px
        icon: "size-11",                       // 44px
      },
    },
  },
);
```

### 3. Libellés visibles (✅ Confirmé dans le code)

**Statut** : Tous les boutons d'action ont des libellés textuels visibles.

- Retrait : "Retirer la candidature"
- Présélection : "Présélectionner"
- Acceptation : "Accepter"
- Rejet : "Rejeter"

Pas d'icônes seules sans texte.

### 4. Contraste des couleurs

**À vérifier manuellement** avec l'outil de contraste du navigateur ou un outil comme Stark :

- [ ] Badges sur fond card (clair/sombre)
- [ ] Texte des boutons (variants : default, pop, outline, ghost, destructive)
- [ ] Texte muted-foreground sur fond card
- [ ] Liens (email, téléphone) en couleur primary

**Cible** : WCAG AA (4.5:1 pour texte normal, 3:1 pour texte large)

### 5. Navigation au clavier

**À vérifier manuellement** :

- [ ] Tous les boutons sont focusables (Tab/Shift+Tab)
- [ ] L'ordre de focus est logique (haut en bas, gauche à droite)
- [ ] Les cartes de candidatures extensibles (chevron) sont activables au clavier (Enter/Space)
- [ ] Les confirmations de modal (confirm) sont accessibles au clavier
- [ ] Le focus visible est clair (ring-2 ring-ring)

### 6. Lecteurs d'écran

**À vérifier manuellement** avec VoiceOver (macOS) ou NVDA (Windows) :

- [ ] Les badges de statut sont annoncés correctement
- [ ] Les scores (X/100) sont compréhensibles hors contexte visuel
- [ ] Les détails de contact (email, téléphone) sont correctement annoncés
- [ ] Les confirmations de suppression/acceptation sont claires
- [ ] Les messages de succès/erreur sont annoncés (role="alert" ou aria-live)

### 7. Respect de prefers-reduced-motion

**Statut** : Le design system utilise `duration-[var(--dur-fast)]` pour les transitions. Vérifier que `--dur-fast` est bien réduit à 0 quand `prefers-reduced-motion: reduce`.

**À vérifier** dans `globals.css` ou le token CSS.

### 8. Structures sémantiques

**À vérifier dans le code** :

- [ ] Titres hiérarchiques (h1 → h2 → h3) sans sauts
- [ ] Listes pour les candidatures (actuellement `<div>` - pourrait être `<ul>/<li>`)
- [ ] Liens pour email/téléphone (✅ déjà `<a href="mailto:...">`)
- [ ] Boutons pour actions (✅ déjà `<button>` ou `<Button>`)

### 9. États et retours visuels

**À vérifier manuellement** :

- [ ] États disabled clairement visibles (opacité 50%)
- [ ] États de chargement ("Chargement…", "Retrait en cours…") annoncés
- [ ] Messages de succès/erreur visibles et persistants (3s pour succès)
- [ ] Erreurs 404 (offre d'un autre PM) affichent un message clair

## Outils recommandés

### Navigateur (DevTools)

- Chrome/Edge : Onglet "Lighthouse" → Accessibility
- Firefox : Extension "axe DevTools"
- Safari : Web Inspector → Audit (expérimental)

### Extensions

- [axe DevTools](https://www.deque.com/axe/devtools/) (gratuit pour scan de base)
- [WAVE](https://wave.webaim.org/extension/) (WebAIM)
- [Stark](https://www.getstark.co/) (contraste, simulation daltonisme)

### Lecteurs d'écran

- macOS : VoiceOver (Cmd+F5)
- Windows : NVDA (gratuit) ou JAWS
- iOS : VoiceOver
- Android : TalkBack

## Procédure de test axe-core (futur)

Quand un environnement de test navigateur (Playwright) sera ajouté :

```bash
npm install --save-dev @playwright/test
npx playwright install
npm run test:accessibility
```

Le fichier `test/accessibility.e2e.test.ts` est déjà prêt et attend un runner Playwright.

## Résultats attendus

Conformité WCAG 2.1 AA sur les critères suivants :

- **1.1.1** : Contenu non textuel (images/icônes ont alt ou aria-label)
- **1.3.1** : Info et relations (structure sémantique)
- **1.4.3** : Contraste minimum (4.5:1 texte, 3:1 large)
- **1.4.11** : Contraste non textuel (UI components, 3:1)
- **2.1.1** : Clavier (toutes les fonctions accessibles)
- **2.4.7** : Focus visible
- **2.5.5** : Taille de la cible (44×44px minimum)
- **3.2.4** : Identification cohérente (badges, boutons)
- **4.1.2** : Nom, rôle, valeur (ARIA quand nécessaire)

## Notes

- Les tests axe-core automatisés couvrent ~57% des critères WCAG. Les 43% restants nécessitent des tests manuels (navigation clavier, lecteur d'écran, compréhension du contenu).
- Les vérifications ✅ ci-dessus sont confirmées par inspection du code source.
- Les vérifications avec [ ] nécessitent un test manuel dans un navigateur.
