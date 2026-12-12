import styles from './management.module.css';

export function ManagementSurface({ children }: { children: React.ReactNode }) {
  return <div className={styles.surface}>{children}</div>;
}

export { styles };
