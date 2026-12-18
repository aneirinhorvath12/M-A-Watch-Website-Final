"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore, type FormEvent } from "react";

const subscribe = () => () => {};

export type AccountProfileValues = {
  biography: string;
  linkedInUrl: string;
  photoPath?: string;
  photoAlt: string;
  consentGiven: boolean;
};

export function AccountProfileForm({ profile }: { profile: AccountProfileValues }) {
  const router = useRouter();
  // A native submission before hydration would put the fields in the URL.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const statusId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    setPending(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { Accept: "application/json" },
        body: new FormData(form),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error || "Your profile could not be saved.");
      setMessage(result.message || "Saved.");
      const photo = form.elements.namedItem("photo");
      if (photo instanceof HTMLInputElement) photo.value = "";
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your profile could not be saved.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="account-form" aria-busy={pending} aria-describedby={statusId} onSubmit={submit}>
      <div className="account-form__field">
        <label htmlFor="account-biography">About you</label>
        <textarea id="account-biography" name="biography" defaultValue={profile.biography} maxLength={1500} aria-describedby="account-biography-hint" />
        <span className="account-form__hint" id="account-biography-hint">
          A few sentences on what you study and what you cover. Up to 1,500 characters.
        </span>
      </div>

      <div className="account-form__field">
        <label htmlFor="account-linkedin">LinkedIn</label>
        <input id="account-linkedin" name="linkedInUrl" type="text" inputMode="url" autoComplete="off" defaultValue={profile.linkedInUrl} placeholder="linkedin.com/in/your-name" aria-describedby="account-linkedin-hint" />
        <span className="account-form__hint" id="account-linkedin-hint">Paste the link to your profile in any form.</span>
      </div>

      <div className="account-form__field">
        <label htmlFor="account-photo">Photograph</label>
        {profile.photoPath ? (
          <div className="account-form__photo">
            {/* Served privately to its owner until the profile is public. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={profile.photoPath} alt={profile.photoAlt || "Your current photograph"} />
            <label className="account-form__check">
              <input type="checkbox" name="removePhoto" value="true" /> Remove this photograph
            </label>
          </div>
        ) : null}
        <input id="account-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="account-photo-hint" />
        <span className="account-form__hint" id="account-photo-hint">
          Optional. JPEG, PNG or WebP, up to 5 MB. Without one, your initials are shown.
        </span>
      </div>

      <div className="account-form__field">
        <label htmlFor="account-photo-alt">Describe the photograph</label>
        <input id="account-photo-alt" name="photoAlt" type="text" defaultValue={profile.photoAlt} maxLength={220} aria-describedby="account-photo-alt-hint" />
        <span className="account-form__hint" id="account-photo-alt-hint">
          Read aloud to people who cannot see the picture, for example &ldquo;Portrait of Sam Lee&rdquo;. Needed when you upload a photograph.
        </span>
      </div>

      <div className="account-form__consent">
        <label className="account-form__check">
          <input type="checkbox" name="publicConsent" value="true" defaultChecked={profile.consentGiven} aria-describedby="account-consent-hint" />
          Show me on the public Team page
        </label>
        <p className="account-form__hint" id="account-consent-hint">
          When this is on, your name, role, university and the details above are visible to anyone on the M&amp;A Watch
          website. Turn it off at any time and your profile is taken down straight away.
        </p>
      </div>

      <div className="account-form__actions">
        <button className="button" type="submit" disabled={!ready || pending}>
          {pending ? "Saving…" : "Save profile"}
        </button>
        <p className={`account-form__message ${error ? "account-form__message--error" : ""}`} id={statusId} role="status" aria-live="polite">
          {error || message}
        </p>
      </div>
    </form>
  );
}
