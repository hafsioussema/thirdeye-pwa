'use client';

import { useState } from 'react';
import {
  Building2,
  Layers,
  MapPin,
  Plus,
  Tag,
  Users,
  Maximize2,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface StoreData {
  id: string;
  name: string;
  chain: string;
  type: string;
  address: { street: string; city: string; postalCode: string };
  location: { lng: number; lat: number };
  openingHours: string;
  contactEmail: string;
  contactPhone: string;
}

interface ZoneData {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  order: number;
}

interface SpaceData {
  id: string;
  zoneId: string;
  name: string;
  surfaceArea: number;
  agentCapacity: number;
  allowedActivities: string[];
  equipmentProvided: string[];
  photos: string[];
  locationDetails?: string | null;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
}

interface SpacesViewProps {
  initialStore: StoreData;
  initialZones: ZoneData[];
  initialSpaces: SpaceData[];
}

export function SpacesView({ initialStore, initialZones, initialSpaces }: SpacesViewProps) {
  const store = initialStore;
  const [zones, setZones] = useState<ZoneData[]>(initialZones);
  const [spaces, setSpaces] = useState<SpaceData[]>(initialSpaces);
  const [selectedZone, setSelectedZone] = useState<string>('all');

  // Modals / forms state
  const [showAddSpace, setShowAddSpace] = useState(false);
  const [showAddZone, setShowAddZone] = useState(false);
  const [showOfferModal, setShowOfferModal] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Form states
  const [spaceName, setSpaceName] = useState('');
  const [spaceZoneId, setSpaceZoneId] = useState(initialZones[0]?.id || '');
  const [surfaceArea, setSurfaceArea] = useState('6');
  const [agentCapacity, setAgentCapacity] = useState('2');
  const allowedActivities: string[] = ['ANIMATION', 'VENTE_DIRECTE', 'DEGUSTATION'];
  const [equipmentInput, setEquipmentInput] = useState('Prise électrique 220V, Comptoir');

  // New Zone state
  const [zoneName, setZoneName] = useState('');
  const [zoneDesc, setZoneDesc] = useState('');

  // Offer state
  const [offerPrice, setOfferPrice] = useState('120');
  const [offerRestrictions, setOfferRestrictions] = useState('Tenue soignée exigée');

  const filteredSpaces =
    selectedZone === 'all' ? spaces : spaces.filter((s) => s.zoneId === selectedZone);

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneName.trim()) return;

    try {
      const res = await fetch('/api/spaces/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: zoneName.trim(),
          description: zoneDesc.trim() || undefined,
          order: zones.length + 1,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setZones((prev) => [...prev, created]);
        if (!spaceZoneId) setSpaceZoneId(created.id);
        setShowAddZone(false);
        setZoneName('');
        setZoneDesc('');
        setStatusMessage('Zone créée avec succès.');
        setTimeout(() => setStatusMessage(null), 3000);
      }
    } catch {
      setStatusMessage('Erreur lors de la création de la zone.');
    }
  };

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spaceName.trim() || !spaceZoneId) return;

    try {
      const res = await fetch('/api/spaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneId: spaceZoneId,
          name: spaceName.trim(),
          surfaceArea: parseFloat(surfaceArea) || 5,
          agentCapacity: parseInt(agentCapacity, 10) || 2,
          allowedActivities,
          equipmentProvided: equipmentInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          photos: [],
        }),
      });

      if (res.ok) {
        const created = await res.json();
        setSpaces((prev) => [created, ...prev]);
        setShowAddSpace(false);
        setSpaceName('');
        setStatusMessage('Espace créé avec succès.');
        setTimeout(() => setStatusMessage(null), 3000);
      }
    } catch {
      setStatusMessage("Erreur lors de l'enregistrement de l'espace.");
    }
  };

  const handlePublishOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showOfferModal) return;

    try {
      const res = await fetch('/api/marketplace/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId: showOfferModal,
          title: `Emplacement stand promotionnel - ${store.name}`,
          pricePerDay: parseFloat(offerPrice) || 100,
          minDurationDays: 1,
          restrictions: offerRestrictions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          isPublished: true,
        }),
      });

      if (res.ok) {
        setShowOfferModal(null);
        setStatusMessage('Offre publiée sur la marketplace avec succès !');
        setTimeout(() => setStatusMessage(null), 3000);
      }
    } catch {
      setStatusMessage("Erreur lors de la publication de l'offre.");
    }
  };

  return (
    <div className="grid gap-6">
      {/* Store overview card */}
      <Card className="p-6 bg-card border-input flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="size-12 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
            <Building2 className="size-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold">{store.name}</h2>
              <Badge tone="neutral" className="text-xs">
                {store.type}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
              <MapPin className="size-4 shrink-0 text-muted-foreground" />
              {store.address.street}, {store.address.city}
              <span className="inline-block size-1 rounded-full bg-border" />
              <Clock className="size-4 shrink-0 text-muted-foreground ms-1" />
              {store.openingHours}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowAddZone(true)}>
            <Plus className="size-4 me-1" />
            Créer une zone
          </Button>
          <Button onClick={() => setShowAddSpace(true)}>
            <Plus className="size-4 me-1" />
            Ajouter un stand
          </Button>
        </div>
      </Card>

      {/* Notifications toast feedback */}
      {statusMessage && (
        <div className="p-4 rounded-lg bg-primary/10 border border-primary/20 text-primary text-sm flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Zone filter tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-input">
        <button
          onClick={() => setSelectedZone('all')}
          className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
            selectedZone === 'all'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          Toutes les zones ({spaces.length})
        </button>
        {zones.map((z) => {
          const count = spaces.filter((s) => s.zoneId === z.id).length;
          return (
            <button
              key={z.id}
              onClick={() => setSelectedZone(z.id)}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                selectedZone === z.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              <Layers className="size-3.5" />
              {z.name} ({count})
            </button>
          );
        })}
      </div>

      {/* Spaces Grid */}
      {filteredSpaces.length === 0 ? (
        <Card className="p-12 text-center border-dashed border-input flex flex-col items-center justify-center">
          <Layers className="size-12 text-muted-foreground/50 mb-3" />
          <h3 className="font-semibold text-lg">Aucun stand dans cette zone</h3>
          <p className="text-sm text-muted-foreground max-w-sm mt-1">
            Configurez vos stands disponibles pour permettre aux marques de les réserver.
          </p>
          <Button className="mt-4" onClick={() => setShowAddSpace(true)}>
            <Plus className="size-4 me-1" />
            Ajouter le premier stand
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSpaces.map((space) => {
            const zone = zones.find((z) => z.id === space.zoneId);
            return (
              <Card
                key={space.id}
                className="p-5 border-input bg-card flex flex-col justify-between hover:border-primary/40 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        {zone?.name || 'Zone générale'}
                      </span>
                      <h3 className="font-bold text-base mt-0.5">{space.name}</h3>
                    </div>
                    <Badge
                      tone={space.status === 'ACTIVE' ? 'success' : 'neutral'}
                      className="text-xs"
                    >
                      {space.status === 'ACTIVE' ? 'Disponible' : 'Maintenance'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 my-3 p-2.5 rounded-lg bg-muted/40 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <Maximize2 className="size-3.5 text-foreground" />
                      <span>{space.surfaceArea} m²</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users className="size-3.5 text-foreground" />
                      <span>{space.agentCapacity} agents max</span>
                    </div>
                  </div>

                  <div className="mb-4">
                    <span className="text-xs text-muted-foreground block mb-1.5">
                      Activités autorisées :
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {space.allowedActivities.map((act) => (
                        <span
                          key={act}
                          className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[11px] font-medium"
                        >
                          {act.replace('_', ' ')}
                        </span>
                      ))}
                    </div>
                  </div>

                  {space.equipmentProvided.length > 0 && (
                    <p className="text-xs text-muted-foreground mb-4">
                      <strong>Équipements :</strong> {space.equipmentProvided.join(', ')}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-input flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-xs"
                    onClick={() => setShowOfferModal(space.id)}
                  >
                    <Tag className="size-3.5 me-1" />
                    Publier l&apos;offre
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal / Form: Add Stand */}
      {showAddSpace && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm grid place-items-center p-4">
          <Card className="w-full max-w-lg p-6 bg-card border-input shadow-lg animate-in fade-in-50">
            <h3 className="text-lg font-bold mb-4">Ajouter un stand promotionnel</h3>
            <form onSubmit={handleCreateSpace} className="grid gap-4">
              <div>
                <Label htmlFor="stand-name">Nom du stand</Label>
                <Input
                  id="stand-name"
                  placeholder="ex: Stand A1 - Tête de gondole"
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="stand-zone">Zone</Label>
                  <select
                    id="stand-zone"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={spaceZoneId}
                    onChange={(e) => setSpaceZoneId(e.target.value)}
                    required
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label htmlFor="stand-surface">Surface ($m^2$)</Label>
                  <Input
                    id="stand-surface"
                    type="number"
                    step="0.5"
                    min="1"
                    max="100"
                    value={surfaceArea}
                    onChange={(e) => setSurfaceArea(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="stand-capacity">Capacité (personnel max)</Label>
                <Input
                  id="stand-capacity"
                  type="number"
                  min="1"
                  max="20"
                  value={agentCapacity}
                  onChange={(e) => setAgentCapacity(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="stand-equip">Équipements fournis (séparés par virgule)</Label>
                <Input
                  id="stand-equip"
                  value={equipmentInput}
                  onChange={(e) => setEquipmentInput(e.target.value)}
                  placeholder="ex: Prise 220V, Wifi, Comptoir d'accueil"
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowAddSpace(false)}
                >
                  Annuler
                </Button>
                <Button type="submit">Enregistrer l&apos;espace</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal / Form: Add Zone */}
      {showAddZone && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm grid place-items-center p-4">
          <Card className="w-full max-w-md p-6 bg-card border-input shadow-lg animate-in fade-in-50">
            <h3 className="text-lg font-bold mb-4">Créer une zone intérieure</h3>
            <form onSubmit={handleCreateZone} className="grid gap-4">
              <div>
                <Label htmlFor="zone-name">Nom de la zone</Label>
                <Input
                  id="zone-name"
                  placeholder="ex: Allée Centrale, Galerie Marchande"
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="zone-desc">Description (optionnelle)</Label>
                <Input
                  id="zone-desc"
                  placeholder="ex: Zone à très fort passage face aux caisses"
                  value={zoneDesc}
                  onChange={(e) => setZoneDesc(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowAddZone(false)}
                >
                  Annuler
                </Button>
                <Button type="submit">Créer la zone</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal / Form: Publish Offer */}
      {showOfferModal && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm grid place-items-center p-4">
          <Card className="w-full max-w-md p-6 bg-card border-input shadow-lg animate-in fade-in-50">
            <h3 className="text-lg font-bold mb-2">Publier une offre de tarification</h3>
            <p className="text-xs text-muted-foreground mb-4">
              Cette offre sera immédiatement visible par les entreprises souhaitant réserver.
            </p>

            <form onSubmit={handlePublishOffer} className="grid gap-4">
              <div>
                <Label htmlFor="offer-price">Prix par jour (en TND)</Label>
                <Input
                  id="offer-price"
                  type="number"
                  min="10"
                  step="5"
                  value={offerPrice}
                  onChange={(e) => setOfferPrice(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="offer-restrictions">Restrictions ou conditions particulières</Label>
                <Input
                  id="offer-restrictions"
                  value={offerRestrictions}
                  onChange={(e) => setOfferRestrictions(e.target.value)}
                  placeholder="ex: Pas de nuisances sonores, horaires stricts"
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowOfferModal(null)}
                >
                  Annuler
                </Button>
                <Button type="submit">Publier sur la Marketplace</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
