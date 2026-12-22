"use client";

import { useActionState } from "react";
import { Mail } from "lucide-react";
import { contactAction } from "@/app/actions/misc";
import { Field, FormAlert, SubmitButton } from "./form-controls";

export function ContactForm() {
  const [state, formAction, pending] = useActionState(contactAction, null);
  const errors = state?.fieldErrors ?? {};
  return (
    <form action={formAction} className="card mt-6 space-y-4 p-5 sm:p-7" noValidate>
      <FormAlert state={state} />
      <Field label="Name" htmlFor="contact-name" error={errors.name} required>
        <input id="contact-name" name="name" className="field" required />
      </Field>
      <Field label="Email" htmlFor="contact-email" error={errors.email} required>
        <input id="contact-email" name="email" type="email" className="field" required />
      </Field>
      <Field label="Subject" htmlFor="contact-subject" error={errors.subject} required>
        <input id="contact-subject" name="subject" className="field" required />
      </Field>
      <Field label="Message" htmlFor="contact-message" error={errors.message} required>
        <textarea id="contact-message" name="message" rows={5} className="field" required />
      </Field>
      <SubmitButton pending={pending} pendingText="Sending…" className="inline-flex">
        <Mail width={16} /> Send message
      </SubmitButton>
    </form>
  );
}
