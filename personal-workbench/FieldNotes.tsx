import { useState, type FormEvent } from "react";
import styles from "./FieldNotes.module.css";

export default function FieldNotes() {
  const [email, setEmail] = useState("");
  const [hasError, setHasError] = useState(false);
  const [message, setMessage] = useState("");

  function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    setHasError(invalid);
    setMessage(
      invalid ? "Enter an email address, then try again." : "You are on the local preview list.",
    );
  }

  return (
    <main className={styles["page"]}>
      <h1 className={styles["heading"]}>Get the field notes</h1>
      <p className={styles["intro"]}>
        A monthly note about neighborhood gardens and the people who tend them.
      </p>
      <form onSubmit={subscribe} noValidate>
        <label htmlFor="field-email">Email address</label>
        <input
          id="field-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button type="submit" className={styles["action"]}>
          Join the list
        </button>
        <div role="status" className={hasError ? styles["error"] : styles["notice"]}>
          {message}
        </div>
      </form>
    </main>
  );
}
