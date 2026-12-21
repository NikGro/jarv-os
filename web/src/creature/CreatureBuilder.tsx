import type { MessageKey } from '@jarvos/i18n';
import {
  Accessory,
  CreatureEyes,
  CreatureGlasses,
  CreatureShape,
  CreatureTexture,
  toggleAccessory,
  type ClientObject,
} from '@jarvos/schema';
import { Pipette, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorNote } from '@/components/error-note';
import { Section } from '@/components/section';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { OptionIcon, type OptionKind } from '@/creature/OptionIcon';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAction } from '@/useAction';

export type CreatureData = ClientObject<'creature'>['data'];

const swatches = [
  '#f2780c',
  '#e8604c',
  '#e0457b',
  '#f08bb4',
  '#c06ad8',
  '#8b5cf6',
  '#2f80ed',
  '#38bdf8',
  '#14b8a6',
  '#65a30d',
  '#eab308',
  '#a16207',
  '#f4efe8',
  '#7c7f88',
  '#2b2b30',
];
const tabs = ['shape', 'eyes', 'glasses', 'accessories', 'texture'] as const;
type Tab = (typeof tabs)[number];

/** Eine Kachel mit Bild; der Name steht für Screenreader und als Tooltip daneben. */
function Tile({
  label,
  selected,
  role,
  onSelect,
  children,
}: {
  label: string;
  selected: boolean;
  /** Einzelauswahl (`radio`) oder an/aus (`toggle`). */
  role: 'radio' | 'toggle';
  onSelect: () => void;
  children: ReactNode;
}) {
  const state =
    role === 'radio' ? { role: 'radio', 'aria-checked': selected } : { 'aria-pressed': selected };
  return (
    <button
      type="button"
      className={cn(
        'grid aspect-square cursor-pointer place-items-center rounded-2xl border-2 border-transparent bg-muted transition-[border-color,transform] outline-none hover:-translate-y-px focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected && 'border-primary',
      )}
      aria-label={label}
      title={label}
      onClick={onSelect}
      {...state}
    >
      {children}
    </button>
  );
}

const tileGrid = 'grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2.5';

/** Eine Auswahl aus festen Möglichkeiten als Kacheln mit Bild. */
function TileChoice<T extends string>({
  label,
  value,
  options,
  text,
  icon,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  text: (option: T) => string;
  icon: (option: T) => OptionKind;
  onChange: (value: T) => void;
}) {
  return (
    <div className={tileGrid} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <Tile
          key={option}
          role="radio"
          label={text(option)}
          selected={value === option}
          onSelect={() => {
            onChange(option);
          }}
        >
          <OptionIcon {...icon(option)} />
        </Tile>
      ))}
    </div>
  );
}

const pick = <T,>(options: readonly T[]): T =>
  options[Math.floor(Math.random() * options.length)] as T;

/** Ein zufälliges, aber stimmiges Aussehen: höchstens ein Extra, selten eine Brille. */
export function surprise(): Partial<CreatureData> {
  return {
    color: pick(swatches),
    shape: pick(CreatureShape.options),
    eyes: pick(CreatureEyes.options),
    glasses: Math.random() < 0.3 ? pick(CreatureGlasses.options) : 'none',
    texture: pick(CreatureTexture.options),
    accessories: Math.random() < 0.6 ? [pick(Accessory.options)] : [],
  };
}

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-2.5" role="group" aria-label={t('settings.creature.color')}>
      {swatches.map((color) => (
        <button
          key={color}
          type="button"
          className={cn(
            'size-11 cursor-pointer rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] ring-offset-2 ring-offset-card outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            value === color && 'ring-2 ring-foreground',
          )}
          style={{ background: color }}
          aria-label={color}
          aria-pressed={value === color}
          onClick={() => {
            onChange(color);
          }}
        />
      ))}
      {/* Eigene Farbe: ein unsichtbarer Farbwähler über einem runden Feld, damit es überall rund bleibt */}
      <label
        className={cn(
          'relative grid size-11 cursor-pointer place-items-center rounded-full border-2 border-dashed text-muted-foreground focus-within:ring-[3px] focus-within:ring-ring/50',
          !swatches.includes(value) && 'border-solid border-foreground text-white',
        )}
        style={swatches.includes(value) ? undefined : { background: value }}
        title={t('settings.creature.custom_color')}
      >
        <Pipette className="size-4" />
        <input
          type="color"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          value={value}
          aria-label={t('settings.creature.custom_color')}
          onChange={(e) => {
            onChange(e.target.value);
          }}
        />
      </label>
    </div>
  );
}

/** Name des Wesens und „Überrasch mich“ für ein zufälliges Aussehen. */
export function CreatureNameRow({ creature }: { creature: ClientObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const update = (changes: Partial<CreatureData>) =>
    void run({ type: 'object.update', id: creature.id, changes });
  return (
    <div className="grid w-full max-w-md grid-cols-1 gap-1 @container">
      <div className="flex flex-col gap-2 @min-[20rem]:flex-row @min-[20rem]:items-end">
        <Field label={t('settings.creature.name')} className="min-w-0 flex-1">
          <Input
            value={nameDraft ?? creature.data.name}
            maxLength={60}
            onChange={(e) => {
              setNameDraft(e.target.value);
            }}
            onBlur={() => {
              const next = nameDraft?.trim();
              if (next && next !== creature.data.name) update({ name: next });
              setNameDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </Field>
        <Button
          variant="secondary"
          onClick={() => {
            update(surprise());
          }}
        >
          <Sparkles />
          {t('settings.creature.surprise')}
        </Button>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

/**
 * Der Baukasten für das Aussehen des Wesens: Farbe und Kacheln für Form, Augen, Brille,
 * Extras und Oberfläche. Jede Wahl gilt sofort, auf allen Geräten.
 */
export function CreatureLookEditor({ creature }: { creature: ClientObject<'creature'> }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const look = creature.data;
  const update = (changes: Partial<CreatureData>) =>
    void run({ type: 'object.update', id: creature.id, changes });
  const tabLabels: Record<Tab, MessageKey> = {
    shape: 'settings.creature.shape',
    eyes: 'settings.creature.eyes',
    glasses: 'settings.creature.glasses',
    accessories: 'settings.creature.accessories',
    texture: 'settings.creature.texture',
  };

  return (
    <>
      <Section title={t('settings.creature.color')} description={t('settings.creature.hint')}>
        <ColorPicker
          value={look.color}
          onChange={(color) => {
            update({ color });
          }}
        />
      </Section>

      <Card>
        <Tabs defaultValue="shape">
          <TabsList aria-label={t('settings.creature.title')}>
            {tabs.map((value) => (
              <TabsTrigger key={value} value={value}>
                {t(tabLabels[value])}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="shape">
            <TileChoice
              label={t('settings.creature.shape')}
              value={look.shape}
              options={CreatureShape.options}
              text={(option) => t(`creature.shape.${option}`)}
              icon={(option) => ({ kind: 'shape', option })}
              onChange={(shape) => {
                update({ shape });
              }}
            />
          </TabsContent>
          <TabsContent value="eyes">
            <TileChoice
              label={t('settings.creature.eyes')}
              value={look.eyes}
              options={CreatureEyes.options}
              text={(option) => t(`creature.eyes.${option}`)}
              icon={(option) => ({ kind: 'eyes', option })}
              onChange={(eyes) => {
                update({ eyes });
              }}
            />
          </TabsContent>
          <TabsContent value="glasses" className="grid gap-3">
            <ColorPicker
              value={look.glassesColor ?? '#222222'}
              onChange={(glassesColor) => {
                update({ glassesColor });
              }}
            />
            <TileChoice
              label={t('settings.creature.glasses')}
              value={look.glasses}
              options={CreatureGlasses.options}
              text={(option) => t(`creature.glasses.${option}`)}
              icon={(option) => ({ kind: 'glasses', option })}
              onChange={(glasses) => {
                update({ glasses });
              }}
            />
          </TabsContent>
          <TabsContent value="accessories" className="grid gap-3">
            <ColorPicker
              value={look.accessoryColor ?? '#4f7bd9'}
              onChange={(accessoryColor) => {
                update({ accessoryColor });
              }}
            />
            <div className={tileGrid} role="group" aria-label={t('settings.creature.accessories')}>
              <Tile
                role="toggle"
                label={t('settings.creature.no_accessories')}
                selected={look.accessories.length === 0}
                onSelect={() => {
                  update({ accessories: [] });
                }}
              >
                <OptionIcon kind="accessory" option={null} />
              </Tile>
              {Accessory.options.map((item) => (
                <Tile
                  key={item}
                  role="toggle"
                  label={t(`creature.accessory.${item}`)}
                  selected={look.accessories.includes(item)}
                  onSelect={() => {
                    update({ accessories: toggleAccessory(look.accessories, item) });
                  }}
                >
                  <OptionIcon kind="accessory" option={item} />
                </Tile>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {t('settings.creature.accessories_hint')}
            </p>
          </TabsContent>
          <TabsContent value="texture">
            <TileChoice
              label={t('settings.creature.texture')}
              value={look.texture}
              options={CreatureTexture.options}
              text={(option) => t(`creature.texture.${option}`)}
              icon={(option) => ({ kind: 'texture', option })}
              onChange={(texture) => {
                update({ texture });
              }}
            />
          </TabsContent>
        </Tabs>
        <ErrorNote error={error} />
      </Card>
    </>
  );
}
