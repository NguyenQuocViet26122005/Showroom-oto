import { cars, carIds } from '@/data/cars';
import styles from './Header.module.css';
import { useCopy, useShowroom } from './store';

export function Header() {
  const t = useCopy();
  const chosen = useShowroom((s) => s.configuration.car);
  const language = useShowroom((s) => s.language);
  const choose = useShowroom((s) => s.choose);
  const toggleLanguage = useShowroom((s) => s.toggleLanguage);
  return (
    <header className={styles.header}>
      <span className={styles.brand}>VOLVO</span>
      <fieldset className={styles.cars}>
        <legend className="visually-hidden">{t.chooseCar}</legend>
        {carIds.map((id) => (
          <label key={id}>
            <input type="radio" name="car" value={id} checked={chosen === id} onChange={() => choose({ car: id })} className="visually-hidden" />
            <span>{cars[id].name}</span> <small>{t.body[cars[id].body]}</small>
          </label>
        ))}
      </fieldset>
      <button type="button" className={styles.language} onClick={toggleLanguage} aria-label={t.switchLanguage} lang={language === 'en' ? 'vi' : 'en'}>
        {language === 'en' ? 'VI' : 'EN'}
      </button>
    </header>
  );
}
