-- Demo Users Seed Script (idempotent)
-- Passwords hashed with bcryptjs (cost 10):
--   creator1  -> Mcaffeine@Creator1
--   creator2  -> Mcaffeine@Creator2
--   approver1 -> Mcaffeine@Approver1
--   lead1     -> Mcaffeine@Lead1

INSERT INTO users (email, username, password_hash, roles)
VALUES
  ('creator1@pepbrands.in',  'creator1',  '$2a$10$EVovXUIbuE2ieoCBHC0FVOrAEbShqZgMoP4gpf/E7Cm/wLX5UtRzO', ARRAY['creator']),
  ('creator2@pepbrands.in',  'creator2',  '$2a$10$W8lzH4W7JYohQZv.SR/JBOfhiqaHWMx9Q.rUNMBb5Pk4ulhVUyvPW', ARRAY['creator']),
  ('approver1@pepbrands.in', 'approver1', '$2a$10$k3kl1ngs9Rc36BbNtOz9ieE3.5XFf9ngMuSvPdGNMF3STIo8Thc3i', ARRAY['approver']),
  ('lead1@pepbrands.in',     'lead1',     '$2a$10$YGh5d1M0Ck.5d5NXzbL3feBrrywEV9.DWJ7O5jlebWgGiPvB./M3a', ARRAY['creator', 'approver'])
ON CONFLICT (username) DO UPDATE
  SET email = EXCLUDED.email,
      password_hash = EXCLUDED.password_hash,
      roles = EXCLUDED.roles;
