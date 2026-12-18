-- The first section of the Team page is now headed "Founders".
UPDATE `team_members` SET `group_name` = 'Founders'
WHERE lower(trim(`group_name`)) = 'founding members';
