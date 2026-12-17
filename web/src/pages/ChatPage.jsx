import { Chat } from '../components/Chat.jsx';

export default function ChatPage() {
  return (
    <>
      <div className="kicker">Members only</div>
      <h1>League chat</h1>
      <p className="lead">Talk with the other FRL pilots. Only approved members can read and write here.</p>
      <Chat room="league" height={520} />
    </>
  );
}
