import { Link } from 'react-router-dom'
import { BookOpen, Building2, CreditCard, Crosshair, History, MessageSquare, Puzzle, Settings2, ShieldCheck, Trophy, UsersRound, UserRound } from 'lucide-react'
import { useUser } from '../contexts/UserContext';
import { RATING_POOLS } from '../utils/timeControls';
import './More.css'
import { useI18n } from '../i18n/I18nContext';

// Mobile users never see the desktop sidebar, so the admin-only /admin route
// is surfaced here for admins (mirrors the sidebar link on desktop).
const adminOption = {
  to: '/admin',
  icon: ShieldCheck,
  title: 'Admin',
  description: 'Manage accounts and fair-play reviews',
};

const staticOptionGroups = [
  {
    title: 'Learn & improve',
    options: [
      { to: '/puzzles', icon: Puzzle, title: 'Puzzles', description: 'Train with the structured lesson scheme' },
      { to: '/openings', icon: BookOpen, title: 'Openings', description: 'Explore opening ideas' },
    ],
  },
  {
    title: 'Community',
    options: [
      { to: '/friends', icon: UsersRound, title: 'Friends', description: 'Connect with other players' },
      { to: '/clubs', icon: Building2, title: 'Clubs', description: 'Find a community to join' },
      { to: '/leaderboard', icon: Trophy, title: 'Leaderboard', description: 'See the top {pools} ratings' },
    ],
  },
  {
    title: 'Your account',
    options: [
      { to: '/history', icon: History, title: 'Game History', description: 'Review your past games' },
      { to: '/stats', icon: Crosshair, title: 'Advanced Stats', description: 'See your grades for openings, tactics, strategy and endgames' },
      { to: '/subscription', icon: CreditCard, title: 'Subscription', description: 'Manage purchases and subscriptions' },
      { to: '/settings', icon: Settings2, title: 'Settings', description: 'Manage your preferences' },
    ],
  },
]

export default function More() {
  const { locale, t } = useI18n();
  const { user } = useUser();
  const ratingPoolList = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(
    RATING_POOLS.map((pool) => t(pool.label)),
  );
  const optionGroups = user?.isAdmin
    ? [...staticOptionGroups, { title: 'Admin', options: [adminOption] }]
    : staticOptionGroups;

  return (
    <section className="more-page" aria-labelledby="more-page-title">
      <div className="more-container">
        <header className="more-page-header">
          <span className="more-page-icon" aria-hidden="true">•••</span>
          <div>
            <h1 id="more-page-title">{t("More")}</h1>
            <p>{t("Discover more ways to play, learn, and connect.")}</p>
          </div>
        </header>

        <div className="more-groups">
          {optionGroups.map((group) => (
            <section className="more-group" key={group.title} aria-labelledby={`more-${group.title.replaceAll(' ', '-').toLowerCase()}`}>
              <h2 id={`more-${group.title.replaceAll(' ', '-').toLowerCase()}`}>{t(group.title)}</h2>
              <div className="more-options">
                {group.options.map((option) => {
                  const Icon = option.icon
                  return (
                    <Link key={option.to} to={option.to} className="more-option">
                      <span className="more-option-icon" aria-hidden="true"><Icon size={18} /></span>
                      <span className="more-option-copy">
                        <span className="more-option-title">{t(option.title)}</span>
                        <span className="more-option-description">{t(option.description, { pools: ratingPoolList })}</span>
                      </span>
                      <span className="more-option-arrow" aria-hidden="true">›</span>
                    </Link>
                  )
                })}
              </div>
            </section>
          ))}

          <section className="more-group" aria-labelledby="more-support">
            <h2 id="more-support">{t("Support")}</h2>
            <div className="more-options">
              <button
                type="button"
                className="more-option more-option--button"
                onClick={() => window.dispatchEvent(new CustomEvent('chess:open-feedback'))}
              >
                <span className="more-option-icon" aria-hidden="true"><MessageSquare size={18} /></span>
                <span className="more-option-copy">
                  <span className="more-option-title">{t("Send feedback")}</span>
                  <span className="more-option-description">{t("Report a bug or tell us what to improve")}</span>
                </span>
                <span className="more-option-arrow" aria-hidden="true">›</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </section>
  )
}
